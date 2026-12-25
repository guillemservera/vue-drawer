import { mount } from '@vue/test-utils'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { defineComponent, h, nextTick, ref } from 'vue'
import DrawerHandle from '../src/components/DrawerHandle.vue'
import DrawerOverlay from '../src/components/DrawerOverlay.vue'
import DrawerPortal from '../src/components/DrawerPortal.vue'
import DrawerContent from '../src/components/DrawerContent.vue'
import DrawerRoot from '../src/components/DrawerRoot.vue'
import { clearDrawerDismissableLayersForTest } from '../src/composables/useDrawerDismissableLayer'
import { clearEscapeLayersForTest } from '../src/composables/useDrawerEscapeLayer'
import type { DrawerSnapPoint } from '../src/utils/drawerTypes'

vi.mock('../src/composables/useDrawerScrollLock', () => ({
	useDrawerScrollLock: () => undefined,
}))

function createPointerEvent(type: string, pointerId: number, pageY: number, pointerType = 'mouse') {
	const event = new PointerEvent(type, {
		bubbles: true,
		cancelable: true,
		composed: true,
		clientX: 0,
		clientY: pageY,
	})

	Object.defineProperties(event, {
		pageY: {
			configurable: true,
			value: pageY,
		},
		pointerId: {
			configurable: true,
			value: pointerId,
		},
		pointerType: {
			configurable: true,
			value: pointerType,
		},
	})

	return event
}

const PortableDemoHarness = defineComponent({
	components: {
		DrawerContent,
		DrawerHandle,
		DrawerOverlay,
		DrawerPortal,
		DrawerRoot,
	},
	setup() {
		const open = ref(true)
		const activeSnapPoint = ref<DrawerSnapPoint | null>('160px')
		const snapPoints: DrawerSnapPoint[] = ['160px', 0.55, 0.92]

		return {
			activeSnapPoint,
			open,
			snapPoints,
		}
	},
	template: `
		<DrawerRoot
			v-model:open="open"
			v-model:active-snap-point="activeSnapPoint"
			:snap-points="snapPoints"
			default-snap-point="160px"
			:fade-from-index="1"
		>
			<DrawerPortal>
				<DrawerOverlay class="demo-overlay" />
				<DrawerContent class="demo-content" aria-label="Portable demo drawer">
					<DrawerHandle class="demo-handle" />
					<button class="demo-focus-target" type="button">Focusable content</button>
				</DrawerContent>
			</DrawerPortal>
		</DrawerRoot>
	`,
})

describe('Drawer', () => {
	afterEach(() => {
		clearDrawerDismissableLayersForTest()
		clearEscapeLayersForTest()
		vi.useRealTimers()
	})

	it('emits content:error and closes when a child throws during render', async () => {
		const Boom = defineComponent({
			name: 'Boom',
			setup() {
				return () => {
					throw new Error('drawer content render failed')
				}
			},
		})

		const wrapper = mount(DrawerRoot, {
			props: {
				defaultOpen: true,
			},
			slots: {
				default: () => h(DrawerContent, null, {
					default: () => h(Boom),
				}),
			},
			global: {
				stubs: {
					Transition: false,
				},
			},
		})

		await nextTick()

		expect(wrapper.emitted('content:error')).toBeTruthy()
		expect(wrapper.emitted('update:open')?.at(-1)).toEqual([false])
	})

	it('supports portal demo dismissal through Escape, overlay pointerdown, and handle drag', async () => {
		vi.useFakeTimers()

		const wrapper = mount(PortableDemoHarness, {
			attachTo: document.body,
			global: {
				stubs: {
					Transition: false,
				},
			},
		})

		await nextTick()

		document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true, cancelable: true }))
		await nextTick()

		expect((wrapper.vm as unknown as { open: boolean }).open).toBe(false)

		;(wrapper.vm as unknown as { open: boolean }).open = true
		await nextTick()

		const overlay = document.querySelector<HTMLElement>('[data-drawer-overlay]')!
		const overlayPointerDown = new PointerEvent('pointerdown', { bubbles: true, cancelable: true })
		overlay.dispatchEvent(overlayPointerDown)
		await nextTick()

		expect(overlayPointerDown.defaultPrevented).toBe(true)
		expect((wrapper.vm as unknown as { open: boolean }).open).toBe(false)

		;(wrapper.vm as unknown as { open: boolean }).open = true
		await nextTick()
		vi.advanceTimersByTime(600)

		const content = document.querySelector<HTMLElement>('[data-drawer-content]')!
		const handle = document.querySelector<HTMLElement>('[data-drawer-handle]')!

		Object.defineProperties(content, {
			getBoundingClientRect: {
				configurable: true,
				value: () => ({
					bottom: 640,
					height: 640,
					left: 0,
					right: 360,
					top: 0,
					width: 360,
					x: 0,
					y: 0,
					toJSON: () => ({}),
				}),
			},
			offsetHeight: {
				configurable: true,
				value: 640,
			},
		})

		handle.dispatchEvent(createPointerEvent('pointerdown', 1, 0))
		handle.dispatchEvent(createPointerEvent('pointermove', 1, 180))
		handle.dispatchEvent(createPointerEvent('pointerup', 1, 180))
		await nextTick()

		expect((wrapper.vm as unknown as { open: boolean }).open).toBe(false)

		wrapper.unmount()
		vi.useRealTimers()
	})
})

const PressTargetsHarness = defineComponent({
	components: {
		DrawerContent,
		DrawerRoot,
	},
	setup() {
		return {
			open: ref(true),
			presses: ref(0),
		}
	},
	template: `
		<DrawerRoot v-model:open="open">
			<DrawerContent aria-label="Press targets">
				<button type="button" @click="presses += 1"><svg><path d="M0 0h8v8H0z" /></svg></button>
				<div data-drawer-no-drag><svg data-no-drag-icon /></div>
				<div data-scroller><svg data-scrolled-icon /></div>
				<div data-shadow-host />
			</DrawerContent>
		</DrawerRoot>
	`,
})

describe('presses and drags that start on something other than an HTML element', () => {
	// jsdom has no pointer capture. As in Chromium, the events of a captured pointer go to the capturing element, and so
	// does the click that ends a mouse press; the click that ends a tap goes to the element under the finger, and a touch
	// drag ends without one.
	let capturing: Element | null = null

	beforeEach(() => {
		vi.useFakeTimers()
		capturing = null
		Object.assign(Element.prototype, {
			setPointerCapture(this: Element) {
				capturing = this
			},
			hasPointerCapture(this: Element) {
				return capturing === this
			},
			releasePointerCapture() {
				capturing = null
			},
		})
	})

	afterEach(() => {
		for (const method of ['setPointerCapture', 'hasPointerCapture', 'releasePointerCapture']) {
			Reflect.deleteProperty(Element.prototype, method)
		}
		clearDrawerDismissableLayersForTest()
		clearEscapeLayersForTest()
		vi.useRealTimers()
	})

	async function mountPressTargets() {
		const wrapper = mount(PressTargetsHarness, { attachTo: document.body })
		await nextTick()
		// A drawer ignores drags for a moment after it opens.
		vi.advanceTimersByTime(600)
		return { wrapper, state: wrapper.vm as unknown as { open: boolean, presses: number } }
	}

	function usePointer(under: Element, pointerType: string, distances: number[] = []) {
		under.dispatchEvent(createPointerEvent('pointerdown', 1, 0, pointerType))
		for (const distance of distances) {
			(capturing ?? under).dispatchEvent(createPointerEvent('pointermove', 1, distance, pointerType))
		}

		const releasedOn = capturing ?? under
		releasedOn.dispatchEvent(createPointerEvent('pointerup', 1, distances.at(-1) ?? 0, pointerType))
		if (pointerType === 'touch' && distances.length > 0) return
		const clicked = pointerType === 'touch' ? under : releasedOn
		clicked.dispatchEvent(new MouseEvent('click', { bubbles: true, cancelable: true, composed: true }))
	}

	it.each([
		['svg', 'mouse'],
		['path', 'mouse'],
		['svg', 'touch'],
		['path', 'touch'],
	])('clicks a button pressed on its icon (%s, %s)', async (selector, pointerType) => {
		const { wrapper, state } = await mountPressTargets()

		usePointer(wrapper.get(`button ${selector}`).element, pointerType)

		expect(state.presses).toBe(1)
		expect(state.open).toBe(true)

		wrapper.unmount()
	})

	it.each(['mouse', 'touch'])('drags the drawer closed from the icon of a button (%s)', async (pointerType) => {
		const { wrapper, state } = await mountPressTargets()

		usePointer(wrapper.get('button path').element, pointerType, [20, 80, 180])

		expect(state.open).toBe(false)

		wrapper.unmount()
	})

	it('does not drag from an icon inside a no-drag zone', async () => {
		const { wrapper, state } = await mountPressTargets()

		usePointer(wrapper.get('[data-no-drag-icon]').element, 'mouse', [20, 80, 180])

		expect(state.open).toBe(true)

		wrapper.unmount()
	})

	it('does not drag from an icon inside a scrolled list', async () => {
		const { wrapper, state } = await mountPressTargets()
		const scroller = wrapper.get('[data-scroller]').element
		Object.defineProperties(scroller, {
			clientHeight: { configurable: true, value: 100 },
			scrollHeight: { configurable: true, value: 400 },
		})
		scroller.scrollTop = 40

		usePointer(wrapper.get('[data-scrolled-icon]').element, 'mouse', [20, 80, 180])

		expect(state.open).toBe(true)

		wrapper.unmount()
	})

	it('clicks a button pressed inside a shadow root', async () => {
		const { wrapper } = await mountPressTargets()
		const button = document.createElement('button')
		const onClick = vi.fn()
		button.addEventListener('click', onClick)
		wrapper.get('[data-shadow-host]').element.attachShadow({ mode: 'open' }).append(button)

		usePointer(button, 'mouse')

		expect(onClick).toHaveBeenCalledOnce()

		wrapper.unmount()
	})
})
