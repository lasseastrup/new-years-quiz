import type { Stat } from './state.ts';

// ─────────────────────────────────────────────────────────────────────────────
//  The evening's photo album. All through the games a photographer nobody knows
//  about takes pictures of what happens to the family (games/arcade/paparazzi.ts),
//  and at the prize-giving they turn up on the big screen.
//
//  The pictures stay in this browser: they're kept in its database, so they
//  survive a reload, and thrown away when the show is started all over.
// ─────────────────────────────────────────────────────────────────────────────

/** Why a picture was taken: something that counts, a victory, the whole gang – or because the host wanted to ('foto', from the phone). */
export type Why = Stat | 'won' | 'group' | 'foto';

export interface Snap {
  id: number;
  /** When (Date.now()). */
  at: number;
  /** The game: its kind, and its name and picture on the card. */
  kind: string;
  title: string;
  icon: string;
  /** Who it's about, and then who else had something to do with it ("kids0", see memberKey). */
  who: string[];
  why: Why;
  /** How good it is. The best ones are shown. */
  worth: number;
  /** The visit to a game that it belongs to. */
  visit: number;
}

const NAME = 'nytaarsquiz-album';
const STORE = 'pics';
/** That's more than anybody will ever look at. */
const MOST = 220;

interface Row {
  id: number;
  snap: Snap;
  blob: Blob;
}

function open(): Promise<IDBDatabase | null> {
  return new Promise((done) => {
    try {
      const q = indexedDB.open(NAME, 1);
      q.onupgradeneeded = () => q.result.createObjectStore(STORE, { keyPath: 'id' });
      q.onsuccess = () => done(q.result);
      q.onerror = q.onblocked = () => done(null);
    } catch {
      // (private mode: then they only last until the next reload)
      done(null);
    }
  });
}

export class Album {
  readonly snaps: Snap[] = [];
  /** Resolves when the pictures from before a reload are back. */
  readonly ready: Promise<void>;
  private readonly blobs = new Map<number, Blob>();
  private readonly db = open();
  private nextId = 1;
  private _visit = 0;
  private cleared = false;

  constructor() {
    this.ready = this.load().catch(() => {});
  }

  private async load(): Promise<void> {
    const db = await this.db;
    if (!db) return;
    const rows = await new Promise<Row[]>((done) => {
      const q = db.transaction(STORE).objectStore(STORE).getAll();
      q.onsuccess = () => done(q.result as Row[]);
      q.onerror = () => done([]);
    });
    // (a new evening began while the old one was being fetched)
    if (this.cleared) return;
    for (const r of rows) {
      // (a game may have been quicker than the database)
      if (this.blobs.has(r.id)) r.snap.id = r.id = this.nextId++;
      this.blobs.set(r.id, r.blob);
      this.snaps.push(r.snap);
      this.nextId = Math.max(this.nextId, r.id + 1);
      this._visit = Math.max(this._visit, r.snap.visit);
    }
    this.snaps.sort((a, b) => a.at - b.at);
  }

  /** A new game begins: its pictures belong together. */
  newVisit(): number {
    return ++this._visit;
  }

  /** Keep a picture. (Making a file of it takes a moment; nobody waits for that.) */
  add(o: Omit<Snap, 'id' | 'at'>, picture: HTMLCanvasElement): Snap {
    const snap: Snap = { ...o, id: this.nextId++, at: Date.now() };
    this.snaps.push(snap);
    if (this.snaps.length > MOST) this.drop([...this.snaps].sort((a, b) => a.worth - b.worth)[0]);
    // by then the graphics card has finished it, so reading it back doesn't hold anything up
    window.setTimeout(() => {
      picture.toBlob(
        (blob) => {
          picture.width = picture.height = 0;
          if (!blob || !this.snaps.includes(snap)) return;
          this.blobs.set(snap.id, blob);
          void this.write((s) => s.put({ id: snap.id, snap, blob } satisfies Row));
        },
        'image/jpeg',
        0.88,
      );
    }, 450);
    return snap;
  }

  drop(snap: Snap): void {
    const i = this.snaps.indexOf(snap);
    if (i < 0) return;
    this.snaps.splice(i, 1);
    this.blobs.delete(snap.id);
    void this.write((s) => s.delete(snap.id));
  }

  clear(): void {
    this.cleared = true;
    this.snaps.length = 0;
    this.blobs.clear();
    void this.write((s) => s.clear());
  }

  private async write(what: (s: IDBObjectStore) => void): Promise<void> {
    const db = await this.db;
    try {
      if (db) what(db.transaction(STORE, 'readwrite').objectStore(STORE));
    } catch {
      /* the disk is full: they're still here until the next reload */
    }
  }

  /** The picture itself, ready to be drawn (or null, if it has gone missing). */
  async picture(snap: Snap): Promise<ImageBitmap | null> {
    const b = this.blobs.get(snap.id);
    if (!b) return null;
    try {
      return await createImageBitmap(b);
    } catch {
      return null;
    }
  }

  /** As a file. */
  blob(snap: Snap): Blob | undefined {
    return this.blobs.get(snap.id);
  }

  /**
   * The best pictures – of somebody (`who`), or of anything. They come from
   * different games as far as possible, and those where he or she is the main
   * character come first.
   */
  best(n: number, o: { who?: string; not?: ReadonlySet<number>; ok?: (s: Snap) => boolean } = {}): Snap[] {
    const { who } = o;
    const value = (s: Snap) => s.worth * (who && s.who[0] === who ? 1.6 : 1);
    const list = this.snaps.filter((s) => this.blobs.has(s.id) && !o.not?.has(s.id) && (!who || s.who.includes(who)) && (o.ok?.(s) ?? true));
    list.sort((a, b) => value(b) - value(a));
    const out: Snap[] = [];
    const kinds = new Map<string, number>();
    // one from each game, then the second-best from each …
    for (let round = 1; out.length < n && round < 9; round++) {
      for (const s of list) {
        if (out.length >= n) break;
        if (out.includes(s) || (kinds.get(s.kind) ?? 0) >= round) continue;
        out.push(s);
        kinds.set(s.kind, (kinds.get(s.kind) ?? 0) + 1);
      }
    }
    return out;
  }
}
