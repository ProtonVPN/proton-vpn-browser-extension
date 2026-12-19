import type {Compilation, Compiler} from 'webpack';

/**
 * Uploads source maps as release files (release + dist + URL matching).
 *
 * Self-hosted Sentry 23.6 cannot assemble the artifact bundles sent by
 * @sentry/bundler-plugins (and its JS CLI), so this uses the older
 * /releases/{version}/files/ API instead.
 */
type Options = {
	authToken: string;
	url: string;
	org: string;
	project: string;
	release: string;
	dist: string;
	/** Prefix of the file names in Sentry, "~/" matches any scheme and host */
	urlPrefix: string;
	/** Which emitted assets to upload */
	test: RegExp;
};

type ReleaseFile = {id: string; name: string; dist: string | null};

const log = (message: string) => {
	console.log(`[sentry-upload] ${message}`);
};

const request = async (
	options: Options,
	path: string,
	init: RequestInit = {},
): Promise<Response> => {
	const response = await fetch(`${options.url}/api/0/${path}`, {
		...init,
		headers: {
			Authorization: `Bearer ${options.authToken}`,
			...init.headers,
		},
	});

	if (!response.ok) {
		throw new Error(
			`Sentry API ${init.method || 'GET'} ${path} failed: ${response.status} ${await response.text()}`,
		);
	}

	return response;
};

const getNextCursor = (response: Response): string | undefined => {
	const next = (response.headers.get('link') || '')
		.split(',')
		.find((link) => /rel="next"/.test(link) && /results="true"/.test(link));

	return next?.match(/cursor="([^"]+)"/)?.[1];
};

const listReleaseFiles = async (
	options: Options,
	filesPath: string,
): Promise<ReleaseFile[]> => {
	const files: ReleaseFile[] = [];
	let cursor: string | undefined = '';

	while (cursor !== undefined) {
		const response = await request(
			options,
			`${filesPath}?per_page=100${cursor ? `&cursor=${encodeURIComponent(cursor)}` : ''}`,
		);
		files.push(...((await response.json()) as ReleaseFile[]));
		cursor = getNextCursor(response);
	}

	return files;
};

export const uploadReleaseFiles = async (
	options: Options,
	assets: {name: string; content: Buffer}[],
): Promise<void> => {
	const {org, project, release, dist} = options;

	// Creates the release, or does nothing (208) if it already exists
	await request(options, `organizations/${org}/releases/`, {
		method: 'POST',
		headers: {'Content-Type': 'application/json'},
		body: JSON.stringify({version: release, projects: [project]}),
	});

	const filesPath = `projects/${org}/${project}/releases/${encodeURIComponent(release)}/files/`;
	const names = new Set(assets.map((asset) => options.urlPrefix + asset.name));

	// Each build of the same release + dist replaces the previous files
	// (uploading a name that already exists fails with 409 Conflict)
	for (const file of await listReleaseFiles(options, filesPath)) {
		if ((file.dist || '') === dist && names.has(file.name)) {
			await request(options, `${filesPath}${file.id}/`, {method: 'DELETE'});
		}
	}

	for (const asset of assets) {
		const form = new FormData();
		form.append('name', options.urlPrefix + asset.name);
		form.append('dist', dist);

		const fileName = asset.name.split('/').pop();

		// The shipped JS has no sourceMappingURL comment (hidden-source-map),
		// so tell Sentry where its map is (relative to the JS file URL)
		if (
			!asset.name.endsWith('.map') &&
			names.has(`${options.urlPrefix}${asset.name}.map`)
		) {
			form.append('header', `Sourcemap:${fileName}.map`);
		}

		form.append('file', new Blob([new Uint8Array(asset.content)]), fileName);
		await request(options, filesPath, {method: 'POST', body: form});
	}

	log(`Uploaded ${assets.length} files to ${release} (dist: ${dist})`);
};

export class SentryReleaseFilesPlugin {
	private readonly options: Options;

	constructor(options: Options) {
		this.options = options;
	}

	apply(compiler: Compiler) {
		const name = 'SentryReleaseFilesPlugin';

		compiler.hooks.thisCompilation.tap(name, (compilation: Compilation) => {
			compilation.hooks.processAssets.tapPromise(
				{
					name,
					// After minification and source map generation (DEV_TOOLING)
					stage: compiler.webpack.Compilation.PROCESS_ASSETS_STAGE_ANALYSE,
				},
				async () => {
					// Only files built by webpack (and their source maps), not copied files
					const chunkFiles = new Set<string>();

					for (const chunk of compilation.chunks) {
						[...chunk.files, ...chunk.auxiliaryFiles].forEach((file) =>
							chunkFiles.add(file),
						);
					}

					const names = [...chunkFiles].filter(
						(file) =>
							this.options.test.test(file) && compilation.getAsset(file),
					);

					try {
						await uploadReleaseFiles(
							this.options,
							names.map((file) => ({
								name: file,
								content: compilation.getAsset(file)!.source.buffer(),
							})),
						);
					} catch (error) {
						// Don't block the build when Sentry is unreachable, but make it visible
						console.error('[sentry-upload] Source maps upload failed:', error);
					}

					// Source maps (JS and CSS) are for Sentry only, never write them in the package
					[...chunkFiles]
						.filter(
							(file) => file.endsWith('.map') && compilation.getAsset(file),
						)
						.forEach((file) => compilation.deleteAsset(file));
				},
			);
		});
	}
}
