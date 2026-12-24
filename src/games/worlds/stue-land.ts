import * as THREE from 'three';
import { CatNap } from './cat-nap.ts';
import type { Ctx, Hero } from './kit.ts';
import { diningTable, sofa, xmasTree } from './stue-land-big.ts';
import { lacquer, rug, type Shine } from './stue-land-floor.ts';
import { Room, type RoomBox, type RoomCar, type RoomInfo, type RoomPost, type RoomRoof } from './stue-land-kit.ts';
import { fly, mouse, television, train } from './stue-land-life.ts';
import { landLight, lightUp } from './stue-land-light.ts';
import { MOUSE_WAY, ROOM_HEAPS } from './stue-land-plan.ts';
import { CUSHION, cushion, guard, musicbox, station, teddy, tinrobot, toychest, trollbox } from './stue-land-play.ts';
import { den } from './stue-land-den.ts';
import { armchair, bookcase, clock, fireplace, floorLamp, piano, shell, tvBench } from './stue-land-room.ts';
import { edge, smallThings } from './stue-land-small.ts';
import { bookgate, castle, chess, dollhouse } from './stue-land-toys.ts';
import { flameClock } from './fire.ts';

// ─────────────────────────────────────────────────────────────────────────────
//  STUEN as a landscape: a whole living room on New Year's Eve, seen by toys.
//  This file puts it together; the furniture, the toys, the light and the
//  life in it have files of their own (stue-land-*.ts).
//
//  A game gives `makeLand` the landmarks in ROOM. Afterwards it can ask for
//  the exact floor plan (roomBoxes, roomPosts) and for the train (roomTrain).
// ─────────────────────────────────────────────────────────────────────────────

export { landLight };
export { ROOM, ROOM_CAMPS, ROOM_FIELD, ROOM_HEAPS, ROOM_LAND } from './stue-land-plan.ts';
export { HEAP_BITS, HEAP_H, HEAP_KINDS, HEAP_R, paperHeap, PaperHeaps } from './stue-land-paper.ts';

const infos = new WeakMap<THREE.Object3D, RoomInfo>();
const EMPTY: RoomInfo = { boxes: [], posts: [], roofs: [], train: [] };
/** Every solid box in the room, exactly as it's seen (`root` = the world's root). y0 > 0: there's a way underneath. */
export const roomBoxes = (root: THREE.Object3D): RoomBox[] => (infos.get(root) ?? EMPTY).boxes;
/** Everything solid that is round: legs, figures, balls. Boxes and posts together are complete. */
export const roomPosts = (root: THREE.Object3D): RoomPost[] => (infos.get(root) ?? EMPTY).posts;
/** What there's a way under, and how high it is there: the sofa, the table, the gates of books … (cameras and jumps stay below `y`). */
export const roomRoofs = (root: THREE.Object3D): RoomRoof[] => (infos.get(root) ?? EMPTY).roofs;
/** The engine and its wagons, where they are right now (the same objects in every frame). */
export const roomTrain = (root: THREE.Object3D): RoomCar[] => (infos.get(root) ?? EMPTY).train;

/** What moves in the room, from all the parts. */
type Tick = (dt: number, t: number) => void;
interface Work {
  room: Room;
  ticks: Tick[];
  shine: Shine;
}
const works = new WeakMap<Ctx, Work>();
function work(ctx: Ctx): Work {
  let w = works.get(ctx);
  if (!w)
    works.set(
      ctx,
      (w = {
        room: new Room(ctx),
        ticks: [],
        shine: { uTime: { value: 0 }, uTv: { value: new THREE.Color(0.35, 0.5, 0.95) }, uFlash: { value: new THREE.Color(0, 0, 0) }, uPlan: { value: null } },
      }),
    );
  return w;
}

type Maker = (w: Work, h: Hero) => void;
const KINDS: Record<string, Maker> = {
  room(w, h) {
    const { night, tick } = shell(w.room, h.shut);
    w.ticks.push(tick);
    // (the light needs to know the rockets, and the floor needs to know where everything stands)
    w.ticks.push(lightUp(w.room, night, h.power));
  },
  catnap(w, h) {
    cushion(w.room, h);
    const cat = new CatNap(CUSHION);
    cat.root.position.set(h.x, CUSHION, h.z);
    cat.root.rotation.y = h.rot ?? 0;
    w.room.ctx.resident(cat);
  },
  roomrug: (w, h) => rug(w.room, h),
  roomfire: (w, h) => fireplace(w.room, h),
  roomtv(w, h) {
    const { at, turn } = tvBench(w.room, h);
    w.ticks.push(television(w.room, at, turn, w.shine));
  },
  roomshelf: (w, h) => bookcase(w.room, h),
  roomclock(w, h) {
    const swing = clock(w.room, h);
    w.ticks.push((_dt, t) => swing(t));
  },
  roompiano: (w, h) => piano(w.room, h),
  roomlamp(w, h) {
    floorLamp(w.room, h);
    w.ticks.push(fly(w.room, new THREE.Vector3(h.x, 46, h.z)));
  },
  roomarmchair: (w, h) => armchair(w.room, h),
  roomtree: (w, h) => xmasTree(w.room, h),
  roomsofa(w, h) {
    const { foot } = sofa(w.room, h);
    const rest = foot.rotation.x;
    // Uncle is asleep, but his foot is still dancing
    w.ticks.push((_dt, t) => (foot.rotation.x = rest + Math.sin(t * 2.6) * 0.16 * Math.max(0, Math.sin(t * 0.37))));
  },
  roomtable: (w, h) => diningTable(w.room, h),
  castle: (w, h) => castle(w.room, h),
  dollhouse: (w, h) => dollhouse(w.room, h),
  bookgate: (w, h) => bookgate(w.room, h),
  chess: (w, h) => chess(w.room, h),
  trollbox: (w, h) => void w.ticks.push(trollbox(w.room, h)),
  tinrobot: (w, h) => void w.ticks.push(tinrobot(w.room, h)),
  guard: (w, h) => guard(w.room, h),
  station: (w, h) => station(w.room, h),
  musicbox: (w, h) => void w.ticks.push(musicbox(w.room, h)),
  roomchest: (w, h) => toychest(w.room, h),
  roombear: (w, h) => teddy(w.room, h),
  roomtrain(w, h) {
    const { tick, light } = train(w.room, h);
    const halo = w.room.glows.add(light, 17, '#ffd690', 0.75);
    w.ticks.push((dt, t) => {
      tick(dt, t);
      w.room.glows.move(halo, light);
    });
  },
  roomedge: (w) => edge(w.room),
  roombits: (w) => void w.ticks.push(smallThings(w.room)),
  // Kurt's corner by the fire, for the pause
  roomden: (w) => den(w.room),
  roommouse: (w) => void w.ticks.push(mouse(w.room, MOUSE_WAY)),
};

/** The hero kinds the landscape adds to the living room. */
export const LAND_HEROES: Record<string, (ctx: Ctx, h: Hero) => void> = Object.fromEntries(
  Object.entries(KINDS).map(([kind, make]) => [kind, (ctx: Ctx, h: Hero) => make(work(ctx), h)]),
);

/** Is this the room (and not just the living room's floor with other landmarks)? */
export const isRoom = (ctx: Ctx): boolean => ctx.heroes.some((h) => h.kind === 'room');

/** When all the landmarks stand where they should: the floor, and everything that moves. */
export function finishRoom(ctx: Ctx): void {
  const w = work(ctx);
  const { room } = w;
  infos.set(ctx.root, room.info);
  for (const p of ROOM_HEAPS) ctx.spot(p.x, 0, p.z);
  room.finish();
  const floor = ctx.root.children.find((c) => c.name === 'ground') as THREE.Mesh<THREE.BufferGeometry, THREE.MeshStandardMaterial>;
  floor.material.map?.dispose();
  floor.material.dispose();
  floor.material = lacquer(room, w.shine) as THREE.MeshStandardMaterial;
  // (a flat floor doesn't need the hundred thousand triangles a hilly land has)
  const size = new THREE.Box3().setFromBufferAttribute(floor.geometry.attributes.position as THREE.BufferAttribute).getSize(new THREE.Vector3());
  floor.geometry.dispose();
  floor.geometry = new THREE.PlaneGeometry(size.x, size.z, 8, 8).rotateX(-Math.PI / 2);
  if (room.info.boxes.length) w.ticks.push(room.look());
  ctx.animate((dt, t) => {
    w.shine.uTime.value = room.glows.time.value = t;
    flameClock(t);
    for (const f of w.ticks) f(dt, t);
  });
}
