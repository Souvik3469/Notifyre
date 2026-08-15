const SVG_NS = 'http://www.w3.org/2000/svg'

function createBellIcon(): SVGSVGElement {
  const svg = document.createElementNS(SVG_NS, 'svg')
  svg.setAttribute('width', '22')
  svg.setAttribute('height', '22')
  svg.setAttribute('viewBox', '0 0 24 24')
  svg.setAttribute('fill', 'none')
  svg.setAttribute('aria-hidden', 'true')

  const path = document.createElementNS(SVG_NS, 'path')
  path.setAttribute(
    'd',
    'M12 2a6 6 0 0 0-6 6v3.5c0 .6-.2 1.2-.6 1.7L4 15h16l-1.4-1.8a2.7 2.7 0 0 1-.6-1.7V8a6 6 0 0 0-6-6ZM9.5 18a2.5 2.5 0 0 0 5 0h-5Z',
  )
  path.setAttribute('fill', 'currentColor')
  svg.appendChild(path)

  return svg
}

export function createBellButton(onClick: () => void): { button: HTMLButtonElement; badge: HTMLSpanElement } {
  const button = document.createElement('button')
  button.type = 'button'
  button.className = 'nfy-bell-button'
  button.setAttribute('aria-label', 'Notifications')
  button.appendChild(createBellIcon())

  const badge = document.createElement('span')
  badge.className = 'nfy-badge'
  badge.hidden = true
  button.appendChild(badge)

  button.addEventListener('click', onClick)

  return { button, badge }
}
