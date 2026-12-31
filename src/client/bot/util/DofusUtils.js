const MAP_WIDTH = 14;
const MAP_HEIGHT = 20;
const TOTAL_CELLS = 560;

// Mapeo isométrico estándar de Dofus (560 celdas -> coordenadas x, y)
const CELL_TO_POINT = {};
const POINT_TO_CELL = {};

(function initGrid() {
  let cellId = 0;
  for (let b = 0; b < MAP_HEIGHT; b++) {
    for (let a = 0; a < MAP_WIDTH; a++) {
      const x = a + b;
      const y = a - b;
      CELL_TO_POINT[cellId] = { x, y };
      POINT_TO_CELL[`${x}_${y}`] = cellId;
      cellId++;
    }
    for (let a = 0; a < MAP_WIDTH; a++) {
      const x = a + b + 1;
      const y = a - b;
      CELL_TO_POINT[cellId] = { x, y };
      POINT_TO_CELL[`${x}_${y}`] = cellId;
      cellId++;
    }
  }
})();

const mapPoint = {
  getNeighbourCells: getNeighbors,
  getMapPointFromCellId(cellId) {
    return CELL_TO_POINT[cellId];
  },
  getCellIdFromMapPoint(x, y) {
    return POINT_TO_CELL[`${x}_${y}`];
  }
};

const losDetector = {
  getCellDistance(cellA, cellB) {
    const p1 = mapPoint.getMapPointFromCellId(cellA);
    const p2 = mapPoint.getMapPointFromCellId(cellB);
    if (!p1 || !p2) return 999;
    return Math.abs(p1.x - p2.x) + Math.abs(p1.y - p2.y);
  }
};

function getLine(x1, y1, x2, y2) {
  const line = [];
  let dx = Math.abs(x2 - x1);
  let dy = Math.abs(y2 - y1);
  let sx = x1 < x2 ? 1 : -1;
  let sy = y1 < y2 ? 1 : -1;
  let err = dx - dy;
  let cx = x1;
  let cy = y1;

  while (true) {
    if (!(cx === x1 && cy === y1)) {
      line.push({ x: cx, y: cy });
    }
    if (cx === x2 && cy === y2) break;
    const e2 = 2 * err;
    if (e2 > -dy) {
      err -= dy;
      cx += sx;
    }
    if (e2 < dx) {
      err += dx;
      cy += sy;
    }
  }
  return line;
}

const spellShapes = {
  getSpellRange(mapCells, myCellId, spellLevel, spell) {
    const origin = mapPoint.getMapPointFromCellId(myCellId);
    if (!origin || !spellLevel) return [];

    const minRange = spellLevel.minRange || 0;
    const maxRange = spellLevel.range || 0;
    const castInLine = !!spellLevel.castInLine;
    const castInDiagonal = !!spellLevel.castInDiagonal;
    const coords = [];

    for (let cellId = 0; cellId < TOTAL_CELLS; cellId++) {
      const target = mapPoint.getMapPointFromCellId(cellId);
      if (!target) continue;
      const dx = Math.abs(target.x - origin.x);
      const dy = Math.abs(target.y - origin.y);
      const dist = dx + dy;

      if (dist < minRange || dist > maxRange) continue;

      if (castInLine || castInDiagonal) {
        const isLine = dx === 0 || dy === 0;
        const isDiag = dx === dy;
        if (castInLine && castInDiagonal && !isLine && !isDiag) continue;
        if (castInLine && !castInDiagonal && !isLine) continue;
        if (!castInLine && castInDiagonal && !isDiag) continue;
      }

      coords.push([target.x, target.y]);
    }
    return coords;
  },

  getSpellEffectZone(mapCells, fromCellId, toCellId, zoneEffect) {
    const zone = {};
    const target = mapPoint.getMapPointFromCellId(toCellId);
    if (!target) return zone;

    // Si el hechizo tiene forma definida (ej. C = círculo, X = cruz, L = línea), calcula el radio
    const shape = zoneEffect && zoneEffect.zoneShape ? String.fromCharCode(zoneEffect.zoneShape) : 'P';
    const size = (zoneEffect && zoneEffect.zoneSize) || 0;

    if (size === 0 || shape === 'P') {
      zone[toCellId] = true;
      return zone;
    }

    const origin = mapPoint.getMapPointFromCellId(fromCellId);
    const dirX = origin ? Math.sign(target.x - origin.x) : 0;
    const dirY = origin ? Math.sign(target.y - origin.y) : 0;

    for (let cellId = 0; cellId < TOTAL_CELLS; cellId++) {
      const pt = mapPoint.getMapPointFromCellId(cellId);
      if (!pt) continue;
      const dx = pt.x - target.x;
      const dy = pt.y - target.y;
      const dist = Math.abs(dx) + Math.abs(dy);

      if (shape === 'C' && dist <= size) {
        zone[cellId] = true;
      } else if (shape === 'X' && (dx === 0 || dy === 0) && dist <= size) {
        zone[cellId] = true;
      } else if (shape === 'L' && origin) {
        for (let step = 0; step <= size; step++) {
          if (pt.x === target.x + dirX * step && pt.y === target.y + dirY * step) {
            zone[cellId] = true;
          }
        }
      } else if (dist === 0) {
        zone[cellId] = true;
      }
    }
    return zone;
  }
};

function isCellWalkable(mapCells, cellId, occupiedCells) {
  const cell = mapCells[cellId];
  if (!cell) return false;
  const flag = cell.l || 0;
  if (3 !== (7 & flag)) return false;
  if (occupiedCells && occupiedCells[cellId] && occupiedCells[cellId].length > 0) return false;
  return true;
}

function getNeighbors(cellId, diagonal = false) {
  const pt = mapPoint.getMapPointFromCellId(cellId);
  if (!pt) return [];
  const dirs = [[1, 0], [-1, 0], [0, 1], [0, -1]];
  if (diagonal) dirs.push([1,1],[1,-1],[-1,1],[-1,-1]);
  const res = [];
  for (const [dx, dy] of dirs) {
    const nId = mapPoint.getCellIdFromMapPoint(pt.x + dx, pt.y + dy);
    if (nId !== undefined) res.push(nId);
  }
  return res;
}

function installDofusUtils(win) {
  if (!win) return;
  win.utils = win.utils || {};

  win.utils.mapPoint = mapPoint;
  win.utils.losDetector = losDetector;
  win.utils.getLine = getLine;
  win.utils.spellShapes = spellShapes;

  win.utils.inactivityManager = win.utils.inactivityManager || {
    recordActivity() {}
  };

  win.utils.getReachableZone = function(actor, startCellId, policy) {
    const mapCells = win.isoEngine?.mapRenderer?.map?.cells;
    const occupied = win.isoEngine?.actorManager?._occupiedCells || {};
    const stats = win.gui?.playerData?.characters?.getControlledCharacter()?.characteristics;
    const maxMp = policy?.searchDepth ?? (stats ? stats.movementPointsCurrent : 3);

    const zone = {};
    if (!mapCells) return zone;

    const queue = [{ cellId: Number(startCellId), mp: 0 }];
    const visited = { [startCellId]: 0 };

    while (queue.length > 0) {
      const current = queue.shift();
      if (current.mp >= maxMp || policy?.blocked.has(current.cellId)) continue;

      const neighbors = getNeighbors(current.cellId);
      for (const nextCell of neighbors) {
        if (visited[nextCell] !== undefined || policy?.occupied.has(nextCell)) continue;
        if (!isCellWalkable(mapCells, nextCell, occupied)) continue;

        visited[nextCell] = current.mp + 1;
        zone[nextCell] = {
          reachable: true,
          ap: 0,
          mp: current.mp + 1,
          from: current.cellId
        };
        queue.push({ cellId: nextCell, mp: current.mp + 1 });
      }
    }
    return zone;
  };

  win.utils.pathFinder = {
    getPath(fromCellId, toCellId, occupiedCells, allowDiag, stopNextToTarget) {
      const mapCells = win.isoEngine?.mapRenderer?.map?.cells;
      const occupied = occupiedCells || win.isoEngine?.actorManager?._occupiedCells || {};
      if (!mapCells) return [Number(fromCellId)];

      const start = Number(fromCellId);
      const goal = Number(toCellId);
      const queue = [start];
      const cameFrom = { [start]: null };
      let bestNode = start;
      let bestDist = losDetector.getCellDistance(start, goal);

      while (queue.length > 0) {
        const curr = queue.shift();
        const d = losDetector.getCellDistance(curr, goal);
        if (d < bestDist) {
          bestDist = d;
          bestNode = curr;
        }
        if (curr === goal || (stopNextToTarget && d === 1)) {
          bestNode = curr;
          break;
        }
        for (const next of getNeighbors(curr)) {
          if (cameFrom[next] !== undefined) continue;
          // Map changes take place outside combat. Bit 4 only blocks fight movement.
          if (!(mapCells[next]?.l & 1) || (next !== goal && occupied[next]?.length)) continue;
          cameFrom[next] = curr;
          queue.push(next);
        }
      }

      const path = [];
      let curr = bestNode;
      while (curr !== null && curr !== undefined) {
        path.unshift(curr);
        curr = cameFrom[curr];
      }
      return path.length > 0 ? path : [start];
    },

    compressPath(path) {
      if (!Array.isArray(path) || path.length < 2) return [];
      // In this grid, +x goes down-right and +y goes up-right.
      const compressed = [];
      let previous;
      for (let i=1; i<path.length; i++) {
        const a = CELL_TO_POINT[path[i-1]], b = CELL_TO_POINT[path[i]];
        if (!a || !b) return [];
        const dx = b.x-a.x, dy = b.y-a.y;
        if (Math.abs(dx)+Math.abs(dy) !== 1) return [];
        const direction = dx === 1 ? 1 : dx === -1 ? 5 : dy === 1 ? 7 : 3;
        if (direction !== previous) compressed.push((direction << 12) | path[i-1]);
        previous = direction;
      }
      compressed.push((previous << 12) | path[path.length-1]);
      return compressed;
    }
  };
}

export default installDofusUtils;
