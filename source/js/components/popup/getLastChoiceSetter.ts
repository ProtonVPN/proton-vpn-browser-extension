'use popup';
import {Feature} from '../../vpn/Feature';
import {type Choice, setLastChoice} from '../../vpn/lastChoice';
import {each} from '../../tools/each';

/**
 * Create a function that saves the last connection choice together with the
 * current feature options. Right now that's Secure Core, which is stored as
 * `requiredFeatures` when it's enabled and as `excludedFeatures` when it isn't.
 * Fields that are empty are left out.
 *
 * @param isSecureCoreEnabled - Returns whether Secure Core is currently enabled.
 * @returns A setter that persists the given choice merged with feature options.
 */
export const getLastChoiceSetter =
	(isSecureCoreEnabled: () => boolean) => (choice: Choice) => {
		const options = {
			excludedFeatures: 0,
			requiredFeatures: 0,
		};

		each(
			{
				[Feature.SECURE_CORE]: isSecureCoreEnabled(),
			},
			(feature, toggled) => {
				const key = toggled ? 'requiredFeatures' : 'excludedFeatures';
				options[key] = options[key] | Number(feature);
			},
		);

		each(options, (key, value) => {
			if (!value) {
				delete options[key];
			}
		});

		setLastChoice({
			...options,
			...choice,
		});
	};
