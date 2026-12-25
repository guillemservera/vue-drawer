/**
 * What an element reads back after an inline style is set. The CSSOM serializes the value, so
 * `translate(0, 8px)` comes back as `translate(0px, 8px)` and `transform 420ms ease` loses its default easing.
 */
export function getAppliedStyle(property: 'transform' | 'transition', value: string) {
	const element = document.createElement('div')
	element.style[property] = value
	return element.style[property]
}
