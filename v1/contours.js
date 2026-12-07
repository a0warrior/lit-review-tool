// contours.js
//
// Draws a made-up topographic map (contour lines) into an <svg> element.
// It builds a smooth "terrain" from overlapping hills, then traces lines of
// equal elevation with the marching squares method.
//
// The terrain is generated from a fixed seed, so the same page always shows
// the same landscape.

const SVG_NS = "http://www.w3.org/2000/svg";
const LEVEL_COUNT = 18;
const INDEX_EVERY = 5; // every fifth line is drawn heavier, like an index contour

// Small seeded random number generator (mulberry32), so results are repeatable.
function makeRandom(seed) {
  let state = seed >>> 0;
  return function random() {
    state = (state + 0x6d2b79f5) >>> 0;
    let t = state;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

// Adds up a set of round hills (Gaussian bumps) to make an elevation value
// for every grid corner, then rescales all values to the range 0 to 1.
function buildElevationGrid(cols, rows, seed) {
  const random = makeRandom(seed);
  const size = Math.max(cols, rows);
  const hills = [];

  // A few big hills shape the overall landscape.
  for (let i = 0; i < 6; i++) {
    hills.push({
      x: random() * cols,
      y: random() * rows,
      spread: size * (0.08 + random() * 0.16),
      height: 0.5 + random() * 0.8,
    });
  }
  // Many small hills make the lines wobble like real terrain.
  for (let i = 0; i < 16; i++) {
    hills.push({
      x: random() * cols,
      y: random() * rows,
      spread: size * (0.02 + random() * 0.03),
      height: 0.08 + random() * 0.14,
    });
  }

  const grid = [];
  let lowest = Infinity;
  let highest = -Infinity;

  for (let row = 0; row <= rows; row++) {
    const line = [];
    for (let col = 0; col <= cols; col++) {
      let elevation = 0;
      for (const hill of hills) {
        const dx = col - hill.x;
        const dy = row - hill.y;
        elevation += hill.height * Math.exp(-(dx * dx + dy * dy) / (2 * hill.spread * hill.spread));
      }
      line.push(elevation);
      if (elevation < lowest) lowest = elevation;
      if (elevation > highest) highest = elevation;
    }
    grid.push(line);
  }

  const range = highest - lowest || 1;
  for (const line of grid) {
    for (let col = 0; col < line.length; col++) {
      line[col] = (line[col] - lowest) / range;
    }
  }
  return grid;
}

// Where along an edge the contour crosses (0 to 1), given the two corner values.
function crossingPoint(level, valueA, valueB) {
  if (valueA === valueB) return 0.5;
  return (level - valueA) / (valueB - valueA);
}

// For each of the 16 corner patterns, which cell edges the contour joins.
// Cases 5 and 10 are ambiguous and are handled separately below.
const SEGMENTS_BY_CASE = {
  1: [["left", "bottom"]],
  2: [["bottom", "right"]],
  3: [["left", "right"]],
  4: [["top", "right"]],
  6: [["top", "bottom"]],
  7: [["top", "left"]],
  8: [["top", "left"]],
  9: [["top", "bottom"]],
  11: [["top", "right"]],
  12: [["left", "right"]],
  13: [["bottom", "right"]],
  14: [["left", "bottom"]],
};

// Returns SVG path data (a string of line segments) for one elevation level.
function contourPathData(grid, cols, rows, level) {
  const commands = [];

  for (let row = 0; row < rows; row++) {
    for (let col = 0; col < cols; col++) {
      const topLeft = grid[row][col];
      const topRight = grid[row][col + 1];
      const bottomRight = grid[row + 1][col + 1];
      const bottomLeft = grid[row + 1][col];

      let caseIndex = 0;
      if (topLeft > level) caseIndex |= 8;
      if (topRight > level) caseIndex |= 4;
      if (bottomRight > level) caseIndex |= 2;
      if (bottomLeft > level) caseIndex |= 1;
      if (caseIndex === 0 || caseIndex === 15) continue;

      const points = {
        top: [col + crossingPoint(level, topLeft, topRight), row],
        right: [col + 1, row + crossingPoint(level, topRight, bottomRight)],
        bottom: [col + crossingPoint(level, bottomLeft, bottomRight), row + 1],
        left: [col, row + crossingPoint(level, topLeft, bottomLeft)],
      };

      let segments = SEGMENTS_BY_CASE[caseIndex];
      if (caseIndex === 5 || caseIndex === 10) {
        const centerIsHigh = (topLeft + topRight + bottomRight + bottomLeft) / 4 > level;
        const cutCorners = [["top", "left"], ["bottom", "right"]];
        const joinCorners = [["top", "right"], ["left", "bottom"]];
        if (caseIndex === 5) {
          segments = centerIsHigh ? cutCorners : joinCorners;
        } else {
          segments = centerIsHigh ? joinCorners : cutCorners;
        }
      }

      for (const [fromEdge, toEdge] of segments) {
        const from = points[fromEdge];
        const to = points[toEdge];
        commands.push(
          `M${from[0].toFixed(2)} ${from[1].toFixed(2)}L${to[0].toFixed(2)} ${to[1].toFixed(2)}`
        );
      }
    }
  }

  return commands.join("");
}

// Draws the contour lines into the given <svg> element, sized to fit it.
// Returns false if the element has no size yet (for example, if it is hidden).
export function drawContours(svg, options = {}) {
  const { seed = 11, cellSize = 9, animate = false } = options;

  const bounds = svg.getBoundingClientRect();
  if (bounds.width === 0 || bounds.height === 0) return false;

  const cols = Math.ceil(bounds.width / cellSize);
  const rows = Math.ceil(bounds.height / cellSize);
  const grid = buildElevationGrid(cols, rows, seed);

  svg.setAttribute("viewBox", `0 0 ${cols} ${rows}`);
  svg.setAttribute("preserveAspectRatio", "none");
  svg.classList.toggle("animate", animate);
  svg.replaceChildren();

  for (let i = 1; i <= LEVEL_COUNT; i++) {
    const level = i / (LEVEL_COUNT + 1);
    const pathData = contourPathData(grid, cols, rows, level);
    if (!pathData) continue;

    const path = document.createElementNS(SVG_NS, "path");
    path.setAttribute("d", pathData);
    path.setAttribute("class", i % INDEX_EVERY === 0 ? "contour contour-index" : "contour");
    // Lower lines appear first when animating, like water rising.
    path.style.setProperty("--delay", `${i * 70}ms`);
    svg.appendChild(path);
  }

  return true;
}
