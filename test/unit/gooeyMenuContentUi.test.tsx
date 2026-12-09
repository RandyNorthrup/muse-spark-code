// @vitest-environment jsdom
import { fireEvent, render, screen } from '@testing-library/react'
import { describe, expect, it } from 'vitest'
import { GooeyMenuContent, type GooeyItem } from '../../src/webview/components/GooeyMenuContent'

describe('GooeyMenuContent keyboard navigation, nested bursts, and focus lifecycle', () => {
  it('navigates enabled pills with arrow/Home/End keys, opens nested groups, returns on Escape, and closes cleanly', () => {
    const selected: string[] = []
    let closeCount = 0

    const opener = document.createElement('button')
    opener.textContent = 'Open'
    document.body.append(opener)
    opener.focus()

    const items: GooeyItem[] = [
      {
        id: 'copy',
        label: 'Copy text',
        icon: <span>C</span>,
        onSelect: () => {
          selected.push('copy')
        },
      },
      {
        id: 'locked',
        label: 'Locked action',
        icon: <span>L</span>,
        disabled: true,
        onSelect: () => {
          selected.push('locked')
        },
      },
      {
        id: 'more',
        label: 'More actions',
        icon: <span>M</span>,
        children: [
          {
            id: 'sub-one',
            label: 'Sub one',
            icon: <span>1</span>,
            onSelect: () => {
              selected.push('sub-one')
            },
          },
          {
            id: 'sub-two',
            label: 'Sub two',
            icon: <span>2</span>,
            onSelect: () => {
              selected.push('sub-two')
            },
          },
        ],
      },
    ]

    const { unmount } = render(
      <GooeyMenuContent
        items={items}
        label="Row actions"
        origin={{ x: 160, y: 120 }}
        onClose={() => {
          closeCount += 1
        }}
      />,
    )

    const menu = screen.getByRole('menu', { name: 'Row actions' })
    const copyBtn = screen.getByRole('menuitem', { name: 'Copy text' })
    const lockedBtn = screen.getByRole('menuitem', { name: 'Locked action' })
    const moreBtn = screen.getByRole('menuitem', { name: 'More actions' })

    // Initial focus lands on first enabled item; clicking disabled item does nothing
    expect(document.activeElement).toBe(copyBtn)
    fireEvent.click(lockedBtn)
    expect(selected).toEqual([])

    // ArrowDown skips disabled item and moves to 'more'
    fireEvent.keyDown(menu, { key: 'ArrowDown' })
    expect(document.activeElement).toBe(moreBtn)

    // Home/End/ArrowUp wrap cleanly across enabled items
    fireEvent.keyDown(menu, { key: 'Home' })
    expect(document.activeElement).toBe(copyBtn)
    fireEvent.keyDown(menu, { key: 'End' })
    expect(document.activeElement).toBe(moreBtn)
    fireEvent.keyDown(menu, { key: 'ArrowUp' })
    expect(document.activeElement).toBe(copyBtn)

    // Enter selects the active top-level item
    fireEvent.keyDown(menu, { key: 'Enter' })
    expect(selected).toEqual(['copy'])

    // Open second burst via group click, select a child, then press Escape to return to parent group
    fireEvent.click(moreBtn)
    expect(screen.getByRole('menu', { name: 'More actions' })).toBeTruthy()
    const subOne = screen.getByRole('menuitem', { name: 'Sub one' })
    expect(document.activeElement).toBe(subOne)
    fireEvent.click(subOne)
    expect(selected).toEqual(['copy', 'sub-one'])

    fireEvent.keyDown(screen.getByRole('menu', { name: 'More actions' }), { key: 'Escape' })
    expect(screen.getByRole('menu', { name: 'Row actions' })).toBeTruthy()
    expect(document.activeElement).toBe(screen.getByRole('menuitem', { name: 'More actions' }))
    expect(closeCount).toBe(0)

    // Second Escape at top level closes menu and restores focus to opener
    fireEvent.keyDown(screen.getByRole('menu', { name: 'Row actions' }), { key: 'Escape' })
    expect(closeCount).toBe(1)
    expect(document.activeElement).toBe(opener)

    unmount()
    opener.remove()
  })

  it('dismisses automatically when its anchor element becomes hidden', () => {
    const anchor = document.createElement('button')
    anchor.style.display = 'none'
    document.body.append(anchor)
    let closedCount = 0

    const { unmount } = render(
      <GooeyMenuContent
        items={[
          {
            id: 'only',
            label: 'Only action',
            icon: <span>O</span>,
            onSelect: () => undefined,
          },
        ]}
        label="Hidden anchor menu"
        origin={anchor}
        onClose={() => {
          closedCount += 1
        }}
      />,
    )

    expect(closedCount).toBe(1)
    unmount()
    anchor.remove()
  })
})
