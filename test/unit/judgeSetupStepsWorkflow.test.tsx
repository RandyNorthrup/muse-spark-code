// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen } from '@testing-library/react'
import { afterEach, describe, expect, it } from 'vitest'
import {
  DoneStep,
  InstallStep,
  LicenceStep,
  RecommendationStep,
  ScanStep,
} from '../../src/webview/judgeSetup/steps'
import { UI_TEXT } from '../../src/shared/constants'
import type { JudgeSetupCommandMessage, JudgeSetupPhase } from '../../src/shared/judgeSetupSchema'

afterEach(() => {
  cleanup()
})

describe('judgeSetup steps real-code React workflow', () => {
  it('renders Scan, Recommendation, Licence, Install (all phases), and Done steps and posts advanced choices', () => {
    // 1. ScanStep: running, summary lines, and error alert.
    const { rerender } = render(
      <ScanStep
        snapshot={{
          step: 'scan',
          running: true,
          summary: ['CPU: 16 cores', 'RAM: 32 GiB'],
          error: 'probe timed out',
        }}
      />,
    )
    expect(screen.getByText(UI_TEXT.judgeSetupWizard.scanning)).toBeTruthy()
    expect(screen.getByText('CPU: 16 cores')).toBeTruthy()
    expect(screen.getByRole('alert').textContent).toContain('probe timed out')

    // 2. RecommendationStep: model picked, download size, backend, p95, classes, reasons, and Advanced controls.
    const posted: JudgeSetupCommandMessage[] = []
    rerender(
      <RecommendationStep
        snapshot={{
          step: 'recommendation',
          model: 'qwen3-4b',
          fitting: ['qwen3-4b', 'gemma-3-1b'],
          downloadBytes: 2_500_000_000,
          backend: 'cuda',
          p95Ms: 140,
          classes: ['S', 'B'],
          reasons: ['Fits in 8 GiB VRAM'],
          cpuOnly: false,
          hosted: false,
        }}
        post={(message) => {
          posted.push(message)
        }}
      />,
    )
    expect(screen.getByText('Fits in 8 GiB VRAM')).toBeTruthy()

    fireEvent.change(screen.getByLabelText(UI_TEXT.judgeSetupWizard.advancedModel), {
      target: { value: 'gemma-3-1b' },
    })
    fireEvent.click(screen.getByLabelText(UI_TEXT.judgeSetupWizard.cpuOnly))
    for (const label of [UI_TEXT.judgeSetupWizard.hosted, UI_TEXT.judgeSetupWizard.skip]) {
      fireEvent.click(screen.getByRole('button', { name: label }))
    }

    expect(posted).toEqual([
      { command: 'chooseModel', model: 'gemma-3-1b' },
      { command: 'chooseCpuOnly' },
      { command: 'chooseHosted' },
      { command: 'chooseSkip' },
    ])

    // RecommendationStep with no fitting model renders fitsNothing status.
    rerender(
      <RecommendationStep
        snapshot={{
          step: 'recommendation',
          model: undefined,
          fitting: [],
          backend: 'cpu',
          classes: [],
          reasons: [],
          cpuOnly: true,
          hosted: false,
        }}
        post={() => {
          // Sink.
        }}
      />,
    )
    expect(screen.getByText(UI_TEXT.judgeSetupWizard.fitsNothing)).toBeTruthy()

    // 3. LicenceStep: opens licence URL via openExternal callback.
    const opened: string[] = []
    rerender(
      <LicenceStep
        snapshot={{
          step: 'licence',
          model: 'qwen3-4b',
          name: 'Apache-2.0',
          url: 'https://www.apache.org/licenses/LICENSE-2.0',
        }}
        openExternal={(url) => {
          opened.push(url)
        }}
      />,
    )
    fireEvent.click(screen.getByRole('button', { name: UI_TEXT.judgeSetupWizard.licenceLink }))
    expect(opened).toEqual(['https://www.apache.org/licenses/LICENSE-2.0'])

    // 4. InstallStep across every JudgeSetupPhase with progress bar and error alert.
    const phases: readonly JudgeSetupPhase[] = [
      'fetch',
      'verify',
      'install',
      'register',
      'preload',
      'health',
      'smoke',
    ]
    for (const phase of phases) {
      rerender(
        <InstallStep
          snapshot={{
            step: 'install',
            model: 'qwen3-4b',
            phase,
            doneBytes: phase === 'fetch' ? 500_000 : undefined,
            totalBytes: phase === 'fetch' ? 1_000_000 : undefined,
            error: phase === 'smoke' ? 'smoke mismatch' : undefined,
          }}
        />,
      )
      expect(screen.getByRole('status').textContent.length).toBeGreaterThan(0)
      if (phase === 'fetch') expect(screen.getByRole('progressbar')).toBeTruthy()
      else if (phase === 'smoke') {
        expect(screen.getByRole('alert').textContent).toContain('smoke mismatch')
      }
    }

    // 5. DoneStep renders classes, checks, and smoke summary.
    rerender(
      <DoneStep
        snapshot={{
          step: 'done',
          model: 'qwen3-4b',
          backend: 'cuda',
          classes: [{ timingClass: 'S', on: true, reason: 'p95 under 200ms' }],
          checks: [{ family: 'loop', on: true, reason: 'verified' }],
          smokeCorrect: 5,
          smokeTotal: 5,
        }}
      />,
    )
    expect(screen.getByText('S')).toBeTruthy()
    expect(screen.getByText('p95 under 200ms')).toBeTruthy()
    expect(screen.getByText('loop')).toBeTruthy()
    expect(screen.getByText('verified')).toBeTruthy()
  })
})
