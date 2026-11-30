// GAME DEN (owned by World): a cosy games room on the ground floor, next to the Entrance.
// Every indoor game has its own spot with real things to walk up to:
//   ♟️ chessboard on a little table with two stools, 🔴 checkers, ⚫ Flip (a green board), 🫘 Mancala,
//   🚢 Sea Battle (two little screens), 🔲 Dots & Boxes (a notepad), 🎯 a dartboard on the wall,
//   🔴 a Connect Four stand, ❌ a Tic-Tac-Toe chalkboard, 🎨 an easel for Draw & Guess,
//   🕹️ an arcade cabinet with every game, and 🏆 the trophy shelf (scores).
// Walk up to one and the game opens (the games themselves are made by Activities: activities.open).
// The Den is part of every building (building.js puts it there); nothing is saved.

import * as THREE from 'three';

export const DEN_W = 10, DEN_D = 8;

/** Where each station stands (cells of the Den). game = the Activities id it opens. */
export function denStations(w, d) {
  const back = [
    { id: 'darts', game: 'darts', label: 'Darts', x: 1, z: 0 },
    { id: 'connect4', game: 'connect4', label: 'Connect Four', x: 3, z: 0 },
    { id: 'draw', game: 'draw', label: 'Draw & Guess', x: 5, z: 0 },
    { id: 'tictactoe', game: 'tictactoe', label: 'Tic-Tac-Toe', x: 7, z: 0 },
    { id: 'arcade', game: 'games', label: 'All games', x: w - 1, z: 0 },
  ];
  const tables = [
    { id: 'chess', game: 'chess', label: 'Chess', x: 1, z: 3 },
    { id: 'checkers', game: 'checkers', label: 'Checkers', x: 4, z: 3 },
    { id: 'flip', game: 'flip', label: 'Flip', x: 7, z: 3 },
    { id: 'mancala', game: 'mancala', label: 'Mancala', x: 1, z: d - 2 },
    { id: 'seabattle', game: 'seabattle', label: 'Sea Battle', x: 4, z: d - 2 },
    { id: 'dots', game: 'dots', label: 'Dots & Boxes', x: 7, z: d - 2 },
  ];
  const trophy = { id: 'trophy', game: 'leaderboard', label: 'Scores', x: 0, z: d - 1 };
  return [...back, ...tables, trophy].filter((s) => s.x < w && s.z < d).map((s) => ({ ...s, kind: s.id, size: [1, 1] }));
}

const mats = new Map();
const mat = (c, o = {}) => { const k = c + JSON.stringify(o); if (!mats.has(k)) mats.set(k, new THREE.MeshStandardMaterial({ color: c, roughness: 0.8, flatShading: true, ...o })); return mats.get(k); };
const box = (g, w, h, d, c, x, y, z, o) => { const m = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), mat(c, o)); m.position.set(x, y, z); m.castShadow = true; m.receiveShadow = true; g.add(m); return m; };
const cyl = (g, r, h, c, x, y, z, seg = 12) => { const m = new THREE.Mesh(new THREE.CylinderGeometry(r, r, h, seg), mat(c)); m.position.set(x, y, z); m.castShadow = true; g.add(m); return m; };

/** A board texture: n x n squares in two colours (chess, checkers, flip). */
function boardTex(n, a, b) {
  const cv = document.createElement('canvas'); cv.width = cv.height = 128;
  const g = cv.getContext('2d'); const s = 128 / n;
  for (let i = 0; i < n; i++) for (let j = 0; j < n; j++) { g.fillStyle = (i + j) % 2 ? a : b; g.fillRect(i * s, j * s, s, s); }
  const t = new THREE.CanvasTexture(cv); t.colorSpace = THREE.SRGBColorSpace; t.magFilter = THREE.NearestFilter; return t;
}
function smallTable(g, top = '#7a4e2d') {
  box(g, 0.75, 0.06, 0.75, top, 0, 0.72, 0);
  cyl(g, 0.05, 0.7, '#3a2a20', 0, 0.35, 0, 6); box(g, 0.4, 0.04, 0.4, '#3a2a20', 0, 0.02, 0);
  for (const s of [-1, 1]) { cyl(g, 0.17, 0.05, '#c0392b', 0, 0.45, s * 0.62); cyl(g, 0.03, 0.43, '#3a2a20', 0, 0.21, s * 0.62, 6); } // two stools
}
function boardOn(g, tex, size = 0.5) {
  const b = new THREE.Mesh(new THREE.BoxGeometry(size, 0.03, size), [mat('#5a3a22'), mat('#5a3a22'), new THREE.MeshStandardMaterial({ map: tex, roughness: 0.7 }), mat('#5a3a22'), mat('#5a3a22'), mat('#5a3a22')]);
  b.position.y = 0.77; b.castShadow = true; g.add(b); return b;
}

/** Build the 3D thing for one station. Its centre is the middle of its cell. */
export function stationMesh(st) {
  const g = new THREE.Group();
  const piece = (c, x, z, h = 0.08, r = 0.03) => cyl(g, r, h, c, x, 0.79 + h / 2, z, 8);
  switch (st.id) {
    case 'chess': {
      smallTable(g); boardOn(g, boardTex(8, '#f0d9b5', '#8b5a2b'));
      for (let i = 0; i < 8; i++) { piece('#f7f3ea', -0.22 + i * 0.063, -0.19, 0.07); piece('#2b2b2b', -0.22 + i * 0.063, 0.19, 0.07); }
      piece('#f7f3ea', -0.03, -0.22, 0.14, 0.035); piece('#2b2b2b', 0.03, 0.22, 0.14, 0.035); break; // the kings
    }
    case 'checkers': {
      smallTable(g, '#6b4a2d'); boardOn(g, boardTex(8, '#e8d1a7', '#3b2a20'));
      for (let i = 0; i < 4; i++) for (const [row, c] of [[-0.2, '#c0392b'], [0.2, '#222']]) piece(c, -0.19 + i * 0.125, row, 0.025, 0.026);
      break;
    }
    case 'flip': {
      smallTable(g, '#5d4a3a'); boardOn(g, boardTex(8, '#2e8b57', '#2a7d4f'));
      for (const [x, z, c] of [[-0.03, -0.03, '#fff'], [0.03, 0.03, '#fff'], [0.03, -0.03, '#111'], [-0.03, 0.03, '#111']]) piece(c, x, z, 0.02, 0.026);
      break;
    }
    case 'mancala': {
      smallTable(g, '#8a5a35');
      box(g, 0.62, 0.06, 0.26, '#a0703f', 0, 0.78, 0);
      for (let i = 0; i < 6; i++) for (const z of [-0.06, 0.06]) { cyl(g, 0.035, 0.02, '#5a3a22', -0.2 + i * 0.08, 0.81, z, 8); }
      break;
    }
    case 'seabattle': {
      smallTable(g, '#34495e');
      for (const s of [-1, 1]) { const sc = box(g, 0.4, 0.28, 0.03, '#1b2a3a', 0, 0.92, s * 0.12); sc.rotation.x = s * 0.25; box(g, 0.34, 0.22, 0.01, '#2e86de', 0, 0.92, s * 0.135, { emissive: '#0d3b66' }).rotation.x = s * 0.25; }
      break;
    }
    case 'dots': {
      smallTable(g, '#b07d4f');
      box(g, 0.32, 0.01, 0.42, '#fffaf0', 0, 0.76, 0);
      for (let i = 0; i < 4; i++) for (let j = 0; j < 5; j++) box(g, 0.015, 0.012, 0.015, '#333', -0.11 + i * 0.075, 0.77, -0.15 + j * 0.075);
      box(g, 0.02, 0.02, 0.16, '#f1c40f', 0.14, 0.78, 0.08).rotation.y = 0.5; // a pencil
      break;
    }
    case 'darts': { // a dartboard on the back wall + a throwing line
      const board = new THREE.Mesh(new THREE.CylinderGeometry(0.28, 0.28, 0.05, 20), new THREE.MeshStandardMaterial({ map: dartTex() }));
      board.rotation.x = Math.PI / 2; board.position.set(0, 1.6, -0.42); g.add(board);
      box(g, 0.7, 0.01, 0.06, '#f4efe6', 0, 0.006, 0.45);
      break;
    }
    case 'connect4': {
      box(g, 0.7, 0.62, 0.08, '#1e5bb8', 0, 0.62, -0.2);
      for (let i = 0; i < 7; i++) for (let j = 0; j < 6; j++) {
        const c = (i + j) % 5 === 0 ? '#e74c3c' : (i * j) % 7 === 3 ? '#f1c40f' : '#dfe9f7';
        const d = new THREE.Mesh(new THREE.CylinderGeometry(0.035, 0.035, 0.09, 10), mat(c)); d.rotation.x = Math.PI / 2; d.position.set(-0.27 + i * 0.09, 0.4 + j * 0.085, -0.2); g.add(d);
      }
      for (const s of [-1, 1]) box(g, 0.05, 0.3, 0.3, '#174a96', s * 0.36, 0.15, -0.2);
      break;
    }
    case 'tictactoe': { // a chalkboard on the wall
      box(g, 0.8, 0.8, 0.05, '#7a4e2d', 0, 1.5, -0.43); box(g, 0.7, 0.7, 0.02, '#26402f', 0, 1.5, -0.4);
      for (const k of [-1, 1]) { box(g, 0.02, 0.6, 0.01, '#f4efe6', k * 0.1, 1.5, -0.385); box(g, 0.6, 0.02, 0.01, '#f4efe6', 0, 1.5 + k * 0.1, -0.385); }
      break;
    }
    case 'draw': { // an easel with a canvas
      for (const s of [-1, 1]) { const leg = box(g, 0.04, 1.6, 0.04, '#8a5a35', s * 0.25, 0.8, -0.1); leg.rotation.z = s * 0.1; }
      box(g, 0.04, 1.5, 0.04, '#8a5a35', 0, 0.75, -0.3).rotation.x = -0.25;
      box(g, 0.6, 0.5, 0.03, '#fffaf0', 0, 1.15, -0.05).rotation.x = -0.1;
      box(g, 0.3, 0.08, 0.01, '#e76f51', -0.05, 1.2, -0.03).rotation.z = 0.4;
      break;
    }
    case 'arcade': {
      box(g, 0.7, 1.7, 0.6, '#2b1b4a', 0, 0.85, -0.15);
      box(g, 0.56, 0.42, 0.02, '#4fd1ff', 0, 1.3, 0.16, { emissive: '#1a5f80' });
      box(g, 0.6, 0.1, 0.3, '#3b2a6a', 0, 0.95, 0.25); cyl(g, 0.03, 0.12, '#e74c3c', -0.12, 1.06, 0.25, 6);
      box(g, 0.7, 0.18, 0.04, '#ff4fa3', 0, 1.62, 0.16, { emissive: '#8a1e55' });
      break;
    }
    case 'trophy': {
      box(g, 0.8, 1.2, 0.35, '#7a4e2d', 0, 0.6, -0.2);
      for (const [x, y, c] of [[-0.2, 1.3, '#ffd23f'], [0.15, 1.28, '#c0c0c0'], [0, 0.75, '#cd7f32']]) { cyl(g, 0.06, 0.16, c, x, y, -0.2, 10); cyl(g, 0.04, 0.05, c, x, y - 0.1, -0.2, 8); }
      break;
    }
  }
  g.traverse((o) => { o.userData.station = st.id; });
  return g;
}

function dartTex() {
  const cv = document.createElement('canvas'); cv.width = cv.height = 128;
  const g = cv.getContext('2d');
  for (let i = 0; i < 20; i++) { g.fillStyle = i % 2 ? '#1b1b1b' : '#f3e3c3'; g.beginPath(); g.moveTo(64, 64); g.arc(64, 64, 62, (i / 20) * Math.PI * 2, ((i + 1) / 20) * Math.PI * 2); g.fill(); }
  for (const [r, c] of [[44, '#c0392b'], [40, null], [22, '#27ae60'], [8, '#c0392b']]) { if (!c) continue; g.strokeStyle = c; g.lineWidth = 5; g.beginPath(); g.arc(64, 64, r, 0, 7); g.stroke(); }
  g.fillStyle = '#c0392b'; g.beginPath(); g.arc(64, 64, 5, 0, 7); g.fill();
  const t = new THREE.CanvasTexture(cv); t.colorSpace = THREE.SRGBColorSpace; return t;
}
