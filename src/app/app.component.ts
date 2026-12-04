import { Component, OnInit, OnDestroy, signal } from '@angular/core';
import { CommonModule } from '@angular/common';
import { DataService } from './data/data.service';

@Component({
  selector: 'app-root',
  standalone: true,
  imports: [CommonModule],
  template: `
    <div class="app-container">
      <canvas #bgCanvas class="bg-canvas"></canvas>
      
      <div class="app-content">
        <!-- Topbar -->
        <header class="topbar">
          <div class="logo">
            <span class="glyph">{{ currentModeEmoji() }}</span>
            <span class="logo-text">{{ currentModeName() }}</span>
          </div>
          
          <div class="mode-buttons">
            <button 
              class="mode-btn" 
              [class.active]="dataService.getMode() === 'mtg'"
              (click)="dataService.setMode('mtg')">
              🃏 MTG
            </button>
            <button 
              class="mode-btn" 
              [class.active]="dataService.getMode() === 'geschenke'"
              (click)="dataService.setMode('geschenke')">
              🎁 Geschenke
            </button>
          </div>
        </header>

        <!-- Stage -->
        <main class="stage">
          <!-- Card stack -->
          <div class="card-stack">
            <div class="card ghost-card g2"></div>
            <div class="card ghost-card g1"></div>
            
            <div class="card top" #cardTop>
              <div class="card-art">
                <div class="art-loading">…</div>
                <div class="art-fallback">🃏</div>
              </div>
              
              <div class="badge like" [class.visible]="swipeDirection() === 'like'">LIKE</div>
              <div class="badge nope" [class.visible]="swipeDirection() === 'nope'">NOPE</div>
            </div>
          </div>

          <!-- Actions -->
          <div class="actions">
            <button class="act nope" (click)="decide('nope')" [disabled]="dataService.getState().animating">
              <span class="icon">✕</span>
            </button>
            
            <button class="act undo" (click)="undo()" [disabled]="dataService.getState().animating">
              <span class="icon">↶</span>
            </button>
            
            <button class="act like" (click)="decide('like')" [disabled]="dataService.getState().animating">
              <span class="icon">♥</span>
            </button>
          </div>
        </main>

        <!-- Panels -->
        <aside class="panel" [class.open]="panelOpen()" [attr.aria-hidden]="!panelOpen()">
          <div class="panel-header">
            <h3>💘 Liked cards</h3>
            <button class="close" (click)="closePanel()">✕</button>
          </div>
          
          <div class="panel-body">
            <!-- Panel content -->
          </div>
          
          <div class="panel-actions">
            <button class="btn" (click)="copyLink()">Copy list</button>
            <button class="btn ghost" (click)="closePanel()">Close</button>
          </div>
        </aside>

        <aside class="panel left" [class.open]="leftPanelOpen()" [attr.aria-hidden]="!leftPanelOpen()">
          <div class="panel-header">
            <h3>🚫 Already suggested</h3>
            <button class="close" (click)="closeLeftPanel()">✕</button>
          </div>
          
          <div class="panel-body">
            <!-- Panel content -->
          </div>
          
          <div class="panel-actions">
            <button class="btn ghost" (click)="closeLeftPanel()">Close</button>
          </div>
        </aside>

        <!-- Toast -->
        <div class="toast" [class.show]="toastVisible()">{{ toastMessage() }}</div>

        <!-- Hint -->
        <div class="hint">← reject · → like · Space: Zoom</div>
      </div>
    </div>
  `,
  styles: []
})
export class AppComponent implements OnInit, OnDestroy {
  private readonly _panelOpen = signal(false);
  private readonly _leftPanelOpen = signal(false);
  private readonly _toastVisible = signal(false);
  private readonly _toastMessage = signal('');
  private readonly _swipeDirection = signal<'like' | 'nope' | null>(null);

  panelOpen = this._panelOpen.asReadonly();
  leftPanelOpen = this._leftPanelOpen.asReadonly();
  toastVisible = this._toastVisible.asReadonly();
  toastMessage = this._toastMessage.asReadonly();
  swipeDirection = this._swipeDirection.asReadonly();

  constructor(public dataService: DataService) {}

  ngOnInit() {
    // Initialize scene
  }

  ngOnDestroy() {
    // Cleanup
  }

  currentModeEmoji(): string {
    return this.dataService.getMode() === 'mtg' ? '🃏' : '🎁';
  }

  currentModeName(): string {
    return this.dataService.getMode() === 'mtg' ? 'MTG' : 'Geschenke';
  }

  decide(decision: 'like' | 'nope') {
    if (this.dataService.getState().animating) return;
    
    this.dataService.updateState((s) => ({ ...s, animating: true }));
    this._swipeDirection.set(decision);
    
    setTimeout(() => {
      this.dataService.updateState((s) => ({ ...s, animating: false }));
      this._swipeDirection.set(null);
    }, 340);
  }

  undo() {
    if (this.dataService.getState().animating) return;
    // Undo logic
  }

  closePanel() {
    this._panelOpen.set(false);
  }

  closeLeftPanel() {
    this._leftPanelOpen.set(false);
  }

  copyLink() {
    // Copy logic
  }

  showToast(message: string) {
    this._toastMessage.set(message);
    this._toastVisible.set(true);
    
    setTimeout(() => {
      this._toastVisible.set(false);
    }, 2400);
  }
}
