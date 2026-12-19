const escapeMap: Record<string, string> = {
	'&': '&amp;',
	'<': '&lt;',
	'>': '&gt;',
	'"': '&quot;',
	"'": '&#39;',
	'/': '&#47;',
};

const escapePattern = /[&<>"'/]/g;

export const escapeHtml = (text: string) =>
	text.replace(escapePattern, (char) => escapeMap[char]!);
