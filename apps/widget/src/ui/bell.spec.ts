import { createBellButton } from './bell'

describe('createBellButton', () => {
  it('creates a button with an accessible label and a hidden badge by default', () => {
    const { button, badge } = createBellButton(jest.fn())

    expect(button.tagName).toBe('BUTTON')
    expect(button.getAttribute('aria-label')).toBe('Notifications')
    expect(badge.hidden).toBe(true)
  })

  it('invokes the onClick callback when clicked', () => {
    const onClick = jest.fn()
    const { button } = createBellButton(onClick)

    button.click()

    expect(onClick).toHaveBeenCalledTimes(1)
  })

  it('builds the bell glyph via SVG DOM elements, not innerHTML', () => {
    const { button } = createBellButton(jest.fn())
    const svg = button.querySelector('svg')

    expect(svg).not.toBeNull()
    expect(svg?.querySelector('path')).not.toBeNull()
  })
})
