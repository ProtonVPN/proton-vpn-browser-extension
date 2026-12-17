'use popup';
const removeAccents = (text: string): string => {
	try {
		return text.normalize('NFD').replace(/[\u0300-\u036f]/g, '');
	} catch {
		return text
			.replace(/[àáâãäå]/g, 'a')
			.replace(/æ/g, 'ae')
			.replace(/ç/g, 'c')
			.replace(/[èéêë]/g, 'e')
			.replace(/[ìíîï]/g, 'i')
			.replace(/ñ/g, 'n')
			.replace(/[òóôõö]/g, 'o')
			.replace(/œ/g, 'oe')
			.replace(/[ùúûü]/g, 'u')
			.replace(/[ýÿ]/g, 'y');
	}
};

const normalizedTexts = new Map<string, string>();

export const normalize = (text: string): string => {
	let result = normalizedTexts.get(text);

	if (result !== undefined) {
		return result;
	}

	result = text.toLowerCase().replace(/\s/g, '');

	try {
		result = removeAccents(result);
	} catch {
		/* empty */
	}

	normalizedTexts.set(text, result);

	return result;
};
