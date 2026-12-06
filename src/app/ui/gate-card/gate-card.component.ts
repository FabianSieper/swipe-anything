/**
 * Gate card — the full-screen replacement for the app when the storage
 * gate fails (R4, D84; REQUIREMENTS §2 item 6). It must render even when
 * the data layer cannot boot, so it has NO DataService and no scene —
 * just the browser-language strings (like the how-to card) and the one
 * recovery action: reload, which re-runs the gate on a fresh page.
 *
 * Accessibility: the page's only interactive control — the retry button
 * takes the initial focus; the card is the page's labelled main landmark.
 */

import { AfterViewInit, Component, ElementRef, ViewChild } from '@angular/core';
import { gateForLang } from '../../i18n/strings';

@Component({
  // The host element is <app-root> (index.html): bootstrapApplication
  // clears the host element and renders the bootstrapped component into
  // it — the gate and the app never coexist, so the gate claims the same
  // host (a distinct selector would leave the DOM without a match:
  // NG05104).
  selector: 'app-root',
  standalone: true,
  template: `
    <main class="gate-card" [attr.aria-label]="strings.title">
      <div class="gate-card-inner">
        <div class="emoji" aria-hidden="true">🔒</div>
        <h1>{{ strings.title }}</h1>
        <p>{{ strings.hint }}</p>
        <button #retry type="button" (click)="retryClicked()">
          {{ strings.retry }}
        </button>
      </div>
    </main>
  `,
  styles: [
    `
      .gate-card {
        position: fixed;
        inset: 0;
        display: grid;
        place-items: center;
        padding: 2rem;
        /* The app hides the system cursor for its custom thread cursor;
           on the gate page no scene draws one, so restore the default
           (the button below re-declares its pointer cursor). */
        cursor: auto;
      }

      .gate-card-inner {
        text-align: center;
        max-width: 380px;
        padding: 2.4rem 2rem;
        border-radius: 26px;
        background: var(--glass-strong);
        border: 1px solid var(--glass-border);
        box-shadow: var(--glass-shadow);
      }

      .gate-card-inner .emoji {
        font-size: 2.6rem;
        margin-bottom: 0.8rem;
      }

      .gate-card-inner h1 {
        font-family: var(--font-serif);
        font-style: italic;
        font-weight: 600;
        font-size: 1.5rem;
        margin-bottom: 0.5rem;
      }

      .gate-card-inner p {
        font-size: 0.95rem;
        line-height: 1.5;
        margin-bottom: 0.4rem;
      }

      .gate-card-inner button {
        margin: 1.2rem auto 0;
        border: none;
        border-radius: 999px;
        background: var(--ink);
        color: var(--paper);
        font-family: var(--font-sans);
        font-size: 0.9rem;
        font-weight: 600;
        padding: 0.65rem 1.6rem;
        cursor: pointer;
      }

      .gate-card-inner button:hover {
        background: var(--accent-deep);
      }
    `,
  ],
})
export class GateCardComponent implements AfterViewInit {
  readonly strings = gateForLang(
    typeof navigator === 'object' ? navigator.language : undefined,
  );

  @ViewChild('retry') retryButton?: ElementRef<HTMLButtonElement>;

  ngAfterViewInit(): void {
    // The retry button is the page's only control — give it the focus a
    // keyboard user would otherwise have to hunt for (the app's dialogs
    // set their initial focus the same way). ViewChild is only guaranteed
    // here, not in ngOnInit.
    this.retryButton?.nativeElement.focus();
  }

  retryClicked(): void {
    window.location.reload();
  }
}