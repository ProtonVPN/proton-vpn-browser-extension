/* eslint-disable @typescript-eslint/no-unsafe-function-type */
/* eslint-disable @typescript-eslint/ban-ts-comment */
// @ts-ignore
import {getPluralFunc as getPluralFn} from 'plural-forms/minimal-safe';
import {each} from './each';
import {getCountryCode} from './getCountryCode';
import {
	getLanguage,
	getLocale,
	getLocaleForLanguage,
	getPrimaryLanguage,
} from './locale';

interface TranslationConfig {
	headers?: Record<string, string>;
	contexts?: Record<string, Record<string, string[]>>;
}

let currentTranslations: {
	headers?: Record<string, string>;
	contexts?: Record<string, Record<string, {key: string; value: string[]}>>;
} = {};

const variablePlaceholder = '${}';

const variableOrder: Record<string, string[]> = {};

const calculateVariableOrder = (key: string): string[] => {
	const variables: string[] = [];

	key.replace(/\$\{[^}]+}/g, (variable) => {
		variables.push(variable.substring(2, variable.length - 1).trim());

		return '';
	});

	return variables;
};

export const getTranslation = (
	context: string,
	pluralFunction: (value: (string | undefined)[]) => string | undefined,
	template: TemplateStringsArray | string[],
	// eslint-disable-next-line @typescript-eslint/no-explicit-any
	args: any[] = [],
	plurals: string[] = [],
): string => {
	const id = template.join(variablePlaceholder);
	const translations = currentTranslations.contexts?.[context]?.[id];

	if (translations) {
		const {key, value} = translations;
		const order =
			variableOrder[key] || (variableOrder[key] = calculateVariableOrder(key));
		const translatedValue = pluralFunction(value);

		if (translatedValue) {
			return translatedValue.replace(/\$\{[^}]+}/g, (variable) => {
				const index = order.indexOf(
					variable.substring(2, variable.length - 1).trim(),
				);

				return args[index] !== undefined ? args[index] : '';
			});
		}
	}

	return (
		(pluralFunction && pluralFunction([undefined, ...plurals])) ||
		template.reduce(
			(str, chunk, index) =>
				str + chunk + (args[index] !== undefined ? args[index] : ''),
			'',
		)
	);
};

/**
 * Translate a given ID.
 *
 * ⚠️ This function does not support pluralization.
 * ⚠️ String template are not statically collected for this function so it must
 * be used solely on dynamic IDs that are already discoverable for translations
 * via another way, such as values in data-tooltip-title attributes. If your
 * string is static, use c('Info').t`Your text`
 */
// eslint-disable-next-line @typescript-eslint/no-explicit-any
export const translate = (context: string, id: string, args: any[] = []) =>
	getTranslation(context, ([value]) => value, [id], args);

export const translateToggleButtonTitle = (
	button: HTMLElement,
	value: boolean,
) => {
	const titles = button.getAttribute('data-tooltip-title');

	if (titles) {
		const context = button.getAttribute('data-context') || 'Action';
		const {enable, disable} = JSON.parse(titles);
		button.title = translate(context, value ? disable : enable);
	}
};

export const translateArea = (area: ParentNode): void => {
	['svg > title', '[data-trans]'].forEach((selector) => {
		area.querySelectorAll(selector).forEach((element) => {
			element.innerHTML = getTranslation(
				element.getAttribute('data-context') || 'Info',
				([value]) => value,
				[element.innerHTML.trim().replace(/\n\t+/g, '\n')],
			);
		});
	});
};

export class MessageId {
	constructor(
		public readonly template: TemplateStringsArray,
		// eslint-disable-next-line @typescript-eslint/no-explicit-any
		public readonly args: any[],
	) {}
}

// eslint-disable-next-line @typescript-eslint/no-explicit-any
export const msgid = (template: TemplateStringsArray, ...args: any[]) =>
	new MessageId(template, args);

let currentPluralFunc: Function | undefined = undefined;

export class Context {
	constructor(private context: string) {}

	// eslint-disable-next-line @typescript-eslint/no-explicit-any
	t(template: TemplateStringsArray, ...args: any): string {
		return getTranslation(this.context, ([value]) => value, template, args);
	}

	plural(count: number, template: MessageId, ...plurals: string[]): string {
		return getTranslation(
			this.context,
			(values) => {
				if (currentPluralFunc) {
					try {
						return currentPluralFunc(count, values);
					} catch {
						// plural-forms may return a broken function for unknown languages
					}
				}

				return values[Math.abs(count) === 1 ? 0 : 1];
			},
			template.template,
			template.args,
			plurals,
		);
	}
}

export const c = (context: string) => new Context(context);

const pluralFnBody = (pluralStr: string) => `return args[+ (${pluralStr})];`;

const fnCache: Record<string, Function> = {};

export const makePluralFunc = (pluralStr: string): Function => {
	return (
		fnCache[pluralStr] ||
		(fnCache[pluralStr] = new Function('n', 'args', pluralFnBody(pluralStr)))
	);
};

const pluralRegex = /\splural ?=?([\s\S]*);?/;

export const getPluralFunc = (headers?: Record<string, string>): string => {
	const pluralFormsHeader =
		headers?.['plural-forms'] || 'nplurals=2; plural=(n != 1);';
	let pluralFn = pluralRegex.exec(pluralFormsHeader)?.[1];

	if (pluralFn && pluralFn[pluralFn.length - 1] === ';') {
		pluralFn = pluralFn.slice(0, -1);
	}

	return pluralFn || '(n != 1)';
};

const setCurrentTranslations = (locale: string, config: TranslationConfig) => {
	const contexts: Record<
		string,
		Record<string, {key: string; value: string[]}>
	> = {};

	each(config.contexts || {}, (context, values) => {
		const translations: Record<string, {key: string; value: string[]}> = {};

		each(values, (key, value) => {
			translations[key.replace(/\$\{[^}]+}/g, variablePlaceholder)] = {
				key,
				value,
			};
		});

		contexts[context] = translations;
	});

	currentTranslations = {
		headers: config.headers || {},
		contexts,
	};

	const headers = config.headers;
	currentPluralFunc =
		getPluralFn(headers?.['language'] || locale) ||
		makePluralFunc(getPluralFunc(headers));
};

const loadTranslations = async (locale: string) => {
	switch (locale) {
		case 'es_419':
		case 'es_AR':
		case 'es_CL':
		case 'es_DO':
		case 'es_MX':
			locale = 'es_LA';
			break;
	}

	setCurrentTranslations(
		locale,
		await (await fetch(`/locales/${locale}.json`)).json(),
	);
};

export const fetchTranslations = async () => {
	const locale = getLocale();

	if (locale === 'en_US') {
		setCurrentTranslations(locale, {});

		return;
	}

	try {
		await loadTranslations(locale);
	} catch {
		const fallbackLocale = getLocaleForLanguage(locale.split('_')[0] || '');

		if (fallbackLocale === locale) {
			setCurrentTranslations(locale, {});

			return;
		}

		try {
			await loadTranslations(fallbackLocale);
		} catch {
			setCurrentTranslations('en_US', {});
		}
	}
};

const getStringListFromDataSet = (
	key: string,
	data: DOMStringMap | undefined,
): string[] => {
	const value = data?.[key];

	if (!value) {
		return [];
	}

	try {
		const parsedValue = JSON.parse(value);

		return parsedValue instanceof Array ? parsedValue : [];
	} catch {
		return [];
	}
};

export const getLocaleSupport = (data: DOMStringMap | undefined): string[] => {
	return getStringListFromDataSet('localeSupport', data);
};

export const getHashSeed = (data: DOMStringMap | undefined): string[] => {
	return getStringListFromDataSet('hashSeed', data);
};

export const getQuerySeed = (data: DOMStringMap | undefined): string[] => {
	return getStringListFromDataSet('querySeed', data);
};

export const getCountryName = (
	country: string,
	language?: string,
): string | undefined => {
	country = getCountryCode(country);
	const languages = [`${language || getLanguage() || 'en'}`];
	const shortName = new Intl.DisplayNames(languages, {
		type: 'region',
		style: 'short',
	}).of(country);

	switch (languages[0]?.split(/[_-]/)[0]) {
		case 'jp':
		case 'zh':
			return shortName;
	}

	const longName = new Intl.DisplayNames(languages, {type: 'region'}).of(
		country,
	);

	if (shortName && longName && shortName.length < 6 && longName.length < 14) {
		return longName;
	}

	return shortName;
};

export const getCountryNameOrCode = (
	country: string,
	language?: string,
): string => getCountryName(country, language) || country;

export const getNumberFormatter = (
	language?: string,
	options?: Intl.NumberFormatOptions,
) =>
	new Intl.NumberFormat(language || getPrimaryLanguage() || 'en-US', options);
