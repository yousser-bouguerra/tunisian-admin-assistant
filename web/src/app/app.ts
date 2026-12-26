import { Component, inject, signal } from '@angular/core';
import { HttpClient } from '@angular/common/http';
import { FormsModule } from '@angular/forms';

interface Source { procedureId: string; sourceUrl: string; lastVerified: string; }
interface AskResponse { answer: string; sources: Source[]; }
interface Message { from: 'user' | 'bot'; text: string; sources?: Source[]; }

@Component({
  selector: 'app-root',
  imports: [FormsModule],
  template: `
    <main>
      <h1>Assistant administratif tunisien</h1>

      @for (m of messages(); track $index) {
        <div class="msg" [class.user]="m.from === 'user'" dir="auto">
          {{ m.text }}
          @for (s of m.sources; track s.procedureId) {
            <small>
              <a [href]="s.sourceUrl" target="_blank" rel="noopener">Source officielle</a>
              · vérifié le {{ s.lastVerified }}
            </small>
          }
        </div>
      }

      @if (loading()) { <p>Recherche en cours…</p> }

      <form (ngSubmit)="send()">
        <input name="question" [(ngModel)]="question" dir="auto"
               placeholder="Votre question / سؤالك" autocomplete="off" />
        <button [disabled]="loading() || !question.trim()">Envoyer</button>
      </form>
    </main>
  `,
  styles: `
    main { max-width: 640px; margin: 2rem auto; padding: 0 1rem; font-family: system-ui, sans-serif; }
    .msg { white-space: pre-wrap; border: 1px solid #ccc; border-radius: 8px; padding: .75rem; margin: .5rem 0; }
    .user { background: #e8f0fe; color: #111; }
    small { display: block; margin-top: .5rem; }
    form { display: flex; gap: .5rem; margin-top: 1rem; }
    input { flex: 1; padding: .6rem; }
  `,
})
export class App {
  private http = inject(HttpClient);
  question = '';
  messages = signal<Message[]>([]);
  loading = signal(false);

  send() {
    const q = this.question.trim();
    if (!q || this.loading()) return;

    this.messages.update(list => [...list, { from: 'user', text: q }]);
    this.question = '';
    this.loading.set(true);

    this.http.post<AskResponse>('http://localhost:5080/ask', { question: q }).subscribe({
      next: r => this.reply(r.answer, r.sources),
      error: () => this.reply("Erreur : vérifiez que l'API est démarrée."),
    });
  }

  private reply(text: string, sources?: Source[]) {
    this.messages.update(list => [...list, { from: 'bot', text, sources }]);
    this.loading.set(false);
  }
}