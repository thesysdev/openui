/** "auto" for text with a letter; an amount or a year keeps the page's direction. */
export const autoDir = (text: string) => (/\p{L}/u.test(text) ? "auto" : undefined);
