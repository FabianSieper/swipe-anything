import { bootstrapApplication } from '@angular/platform-browser';
import { AppComponent } from './app/app.component';
import { GateCardComponent } from './app/ui/gate-card/gate-card.component';
import { checkStorage } from './app/data/storage-gate';

// Storage gate (R4, D84): the app persists everything in the browser —
// boot it only when storage actually works. On failure the full-screen
// card explains how to unblock it instead of the app booting into a
// silently broken state (REQUIREMENTS §2 item 6). On success the gate's
// database connection stays cached in db.ts and the app reuses it.
checkStorage()
  .then((storage) =>
    bootstrapApplication(storage.ok ? AppComponent : GateCardComponent),
  )
  .catch((err) => console.error(err));
