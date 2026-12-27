import { Component, ElementRef, signal, viewChild } from '@angular/core';
import { FormsModule } from '@angular/forms';

interface Source { procedureId: string; sourceUrl: string; lastVerified: string; }
const API = 'http://localhost:5080';
interface Message { from: 'user' | 'bot'; text: string; sources?: Source[];
  id?: number; question?: string; documents?: string[]; done?: boolean; }

@Component({
  selector: 'app-root',
  imports: [FormsModule],
  template: `
    <header>
      <div>
        <h1>Vos démarches, simplement</h1>
        <p dir="rtl">جواز السفر ووثائق السفر</p>
      </div>
      @if (messages().length) {
        <button class="ghost" [disabled]="loading()" (click)="messages.set([])">Nouvelle discussion</button>
      }
    </header>

    <main aria-live="polite">
      @if (!messages().length) {
        <h2>Que voulez-vous faire ?</h2>
        <div class="chips">
          @for (s of suggestions; track s) {
            <button dir="auto" (click)="send(s)">{{ s }}</button>
          }
        </div>
      }

      @for (m of messages(); track m.id ?? $index) {
        <article [class.user]="m.from === 'user'">
          <div class="text" dir="auto">{{ m.text }}</div>
          @if (m.documents?.length) {
            <fieldset dir="auto">
              <legend>{{ m.question && isArabic(m.question) ? 'الوثائق المطلوبة' : 'Documents à préparer' }}</legend>
              @for (d of m.documents; track $index) {
                <label><input type="checkbox" /> <span>{{ d }}</span></label>
              }
              <button class="ghost" type="button" (click)="print()">Imprimer</button>
            </fieldset>
            @if (m.sources?.[0]?.procedureId?.endsWith('-tn')) {
            <p>Itinéraire (passeport en Tunisie) :</p>
<ol>
  <li><a [href]="mapUrl('municipalité près de moi')" target="_blank">Municipalité</a> : extrait de naissance (mineur)</li>
  <li><a [href]="mapUrl('photographe près de moi')" target="_blank">Photographe</a> : 4 photos</li>
  <li><a [href]="mapUrl('recette des finances près de moi')" target="_blank">Recette des finances</a> : timbre fiscal</li>
  <li><a [href]="mapUrl('poste de police près de moi')" target="_blank">Poste de police ou garde nationale</a> : dépôt du dossier</li>
</ol>}
          }
          @for (s of m.sources; track s.procedureId) {
            <a class="stamp" [href]="s.sourceUrl" target="_blank" rel="noopener">
              Source officielle<br />vérifiée le {{ s.lastVerified }}
            </a>
          }
          @if (m.from === 'bot') {
            <button class="ghost copy" 
            (click)="copy(m.text, $index)">
              {{ copied() === $index ? 'Copié' : 'Copier' }}
            </button>
            @if (m.done) {
              @if (rated().includes(m.id!)) {
                <small>Merci pour votre avis.</small>
              } @else {
                <button class="ghost" aria-label="Réponse utile" (click)="rate(m, true)">👍</button>
                <button class="ghost" aria-label="Réponse pas utile" (click)="rate(m, false)">👎</button>
              }
            }
          }
        </article>
      }

      @if (loading() && messages().at(-1)?.from === 'user') {
        <article class="typing" aria-label="Recherche en cours"><i></i><i></i><i></i></article>
      }
      <div #end></div>
    </main>

    <form (ngSubmit)="send()">
      <input name="question" [(ngModel)]="question" dir="auto" aria-label="Votre question"
             placeholder="Votre question / سؤالك" autocomplete="off" />
      <button [disabled]="loading() || !question.trim()">Envoyer</button>
    </form>
  `,
  styles: `
    @import url('https://fonts.googleapis.com/css2?family=Alexandria:wght@400;600;700&display=swap');

    :host {
      --bg: #eef3f0; --card: #fff; --ink: #14261f; --green: #0f5c46; --red: #b3262e; --line: #c9d8d0;
      display: flex; flex-direction: column; min-height: 100dvh;
      background: var(--bg); color: var(--ink); font-family: Alexandria, system-ui, sans-serif;
    }
    @media (prefers-color-scheme: dark) {
      :host { --bg: #0d1a15; --card: #152720; --ink: #e8f1ec; --green: #2f8f70; --red: #ff8a8f; --line: #2b453a; }
    }
    * { box-sizing: border-box; }
    header { background: var(--green); color: #fff; padding: 1.25rem max(1rem, calc(50% - 360px));
             display: flex; justify-content: space-between; align-items: center; gap: 1rem; }
    h1 { margin: 0; font-size: 1.4rem; } header p { margin: .25rem 0 0; }
    main, form { width: 100%; max-width: 720px; margin: 0 auto; padding: 1rem; }
    main { flex: 1; }
    button { font: inherit; cursor: pointer; border: 0; border-radius: 999px; padding: .7rem 1.1rem;
             background: var(--green); color: #fff; }
    button:disabled { opacity: .45; cursor: default; }
    button:focus-visible, input:focus-visible, a:focus-visible { outline: 3px solid var(--red); outline-offset: 2px; }
    .ghost { background: transparent; color: inherit; border: 1px solid currentColor; font-size: .8rem; }
    .chips { display: grid; grid-template-columns: repeat(auto-fit, minmax(240px, 1fr)); gap: .75rem; }
    .chips button { background: var(--card); color: var(--ink); border: 1px solid var(--line);
                    border-radius: 12px; text-align: start; transition: border-color .2s, transform .2s; }
    .chips button:hover { border-color: var(--green); transform: translateY(-2px); }
    article { background: var(--card); border: 1px solid var(--line); border-radius: 16px; padding: 1rem;
              margin: .75rem 0; width: fit-content; max-width: 90%; animation: in .25s ease-out; }
    article.user { background: var(--green); color: #fff; margin-inline-start: auto; }
    .text { white-space: pre-wrap; line-height: 1.7; }
    .stamp { display: inline-block; margin: .75rem .75rem 0 0; padding: .4rem .8rem; color: var(--red);
             border: 3px double var(--red); border-radius: 8px; transform: rotate(-3deg);
             font-size: .75rem; font-weight: 600; text-align: center; text-decoration: none; }
    .copy { display: block; margin-top: .75rem; padding: .25rem .8rem; }
    .typing i { display: inline-block; width: 8px; height: 8px; margin: 0 3px; border-radius: 50%;
                background: var(--green); animation: dot 1s infinite; }
    .typing i:nth-child(2) { animation-delay: .15s; } .typing i:nth-child(3) { animation-delay: .3s; }
    form { position: sticky; bottom: 0; background: var(--bg); display: flex; gap: .5rem; }
    input { flex: 1; min-width: 0; font: inherit; padding: .8rem 1.1rem; border-radius: 999px;
            border: 1px solid var(--line); background: var(--card); color: var(--ink); }
    fieldset { margin: .75rem 0 0; border: 1px solid var(--line); border-radius: 12px; }
    label { display: flex; gap: .5rem; margin: .4rem 0; } input[type=checkbox] { flex: 0; }
    label:has(:checked) span { text-decoration: line-through; opacity: .6; }
    @media print { header, form, button, .chips, article.user { display: none !important; } }
    @keyframes in { from { opacity: 0; transform: translateY(8px); } }
    @keyframes dot { 50% { transform: translateY(-6px); } }
    @media (prefers-reduced-motion: reduce) { * { animation: none !important; transition: none !important; } }
  `,
})
export class App {
  private end = viewChild<ElementRef<HTMLElement>>('end');

  question = '';
  messages = signal<Message[]>([]);
  loading = signal(false);
  copied = signal(-1);
  rated = signal<number[]>([]);
  suggestions = [
    'Comment renouveler mon passeport en Tunisie ?',
    "J'ai perdu mon passeport, que faire ?",
    'كيف أجدد جواز سفري؟',
    'أنا مقيم بالخارج، كيف أجدد جواز سفري؟',
  ];

  send(text = this.question) {
    const q = text.trim();
    if (!q || this.loading()) return;

    this.messages.update(list => [...list, { from: 'user', text: q }]);
    this.question = '';
    this.copied.set(-1);
    this.loading.set(true);
    this.scroll();

    this.stream(q);
  }

  private async stream(question: string) {
    const msg: Message = { from: 'bot', text: '', question };
    const show = () => {
      this.loading.set(true);
      this.messages.update(list => [...list.filter(m => m.id !== msg.id), { ...msg }]);
      this.scroll();
    };
    msg.id = Date.now();

    try {
      const res = await fetch(`${API}/ask`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ question, stream: true }),
      });
      if (!res.ok || !res.body) throw new Error();

      const reader = res.body.pipeThrough(new TextDecoderStream()).getReader();
      let buffer = '';
      for (;;) {
        const { value, done } = await reader.read();
        buffer += value ?? '';
        const lines = buffer.split('\n');
        buffer = done ? '' : lines.pop()!;
        for (const line of lines.filter(l => l.trim())) {
          const data = JSON.parse(line);
          msg.text += data.token ?? data.answer ?? '';
          msg.sources = data.sources ?? msg.sources;
          msg.documents = data.documents ?? msg.documents;
          show();
        }
        if (done) break;
      }
      msg.done = true;
    } catch {
      msg.text += "\nImpossible de répondre. Vérifiez que l'API, Docker et Ollama sont démarrés.";
    }
    show();
    this.loading.set(false);
  }
  mapUrl(place: string) {
  return 'https://www.google.com/maps/search/?api=1&query=' + encodeURIComponent(place);
}

  rate(m: Message, useful: boolean) {
    fetch(`${API}/feedback`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ question: m.question, answer: m.text, useful }),
    }).then(r => { if (r.ok) this.rated.update(ids => [...ids, m.id!]); });
  }

  print() {
    window.print();
  }

  isArabic(text: string) {
    return /[\u0600-\u06FF]/.test(text);
  }

  copy(text: string, index: number) {
    navigator.clipboard.writeText(text).then(() => this.copied.set(index));
  }

  private scroll() {
    setTimeout(() => this.end()?.nativeElement.scrollIntoView({ behavior: 'smooth' }));
  }
}