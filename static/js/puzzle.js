const PIECE_NAMES = { p: 'pawn', n: 'knight', b: 'bishop', r: 'rook', q: 'queen', k: 'king' };
const DRAWING_COLORS = { green: '#15781B', red: '#882020', blue: '#003088' };

class PuzzleBoard {
  constructor(puzzle) {
    this.puzzle = puzzle;
    this.board = document.getElementById('puzzle-board');
    this.squaresElement = document.getElementById('puzzle-squares');
    this.drawingsElement = document.getElementById('puzzle-drawings');
    this.statusElement = document.getElementById('puzzle-status');
    this.promotionPicker = document.getElementById('promotion-picker');
    this.checkUrl = this.board.dataset.checkUrl;
    this.csrfToken = document.querySelector('[name=csrfmiddlewaretoken]').value;

    this.listenForInput();
    this.startPuzzle();
  }

  startPuzzle() {
    this.game = new Chess(this.puzzle.fen);
    this.playerColor = this.game.turn();
    this.orientation = this.playerColor;
    this.selectedSquare = null;
    this.drawings = [];
    this.busy = false;
    this.solved = false;
    this.showStatus(`You play ${this.colorName(this.playerColor)}. Find the best move.`, 'info');
    this.render();
  }

  listenForInput() {
    this.board.addEventListener('contextmenu', (event) => event.preventDefault());
    this.board.addEventListener('pointerdown', (event) => this.pointerDown(event));
    this.board.addEventListener('pointerup', (event) => this.pointerUp(event));
    document.getElementById('flip-board').addEventListener('click', () => this.flipBoard());
    document.getElementById('retry-puzzle').addEventListener('click', () => {
      if (!this.busy) this.startPuzzle();
    });
  }

  pointerDown(event) {
    if (event.target.closest('#promotion-picker')) return;
    const square = this.squareUnderPointer(event);
    if (!square) return;

    if (event.button === 0) {
      this.clickSquare(square);
    }
    if (event.button === 2) {
      this.board.setPointerCapture(event.pointerId);
      this.drawingStart = { square, color: this.drawingColor(event) };
    }
  }

  pointerUp(event) {
    if (event.button !== 2 || !this.drawingStart) return;
    const square = this.squareUnderPointer(event);
    if (square) this.toggleDrawing(this.drawingStart.square, square, this.drawingStart.color);
    this.drawingStart = null;
  }

  squareUnderPointer(event) {
    const rect = this.board.getBoundingClientRect();
    const column = Math.floor(((event.clientX - rect.left) / rect.width) * 8);
    const row = Math.floor(((event.clientY - rect.top) / rect.height) * 8);
    const outsideBoard = column < 0 || column > 7 || row < 0 || row > 7;
    return outsideBoard ? null : this.squaresInViewOrder()[row * 8 + column];
  }

  clickSquare(square) {
    this.drawings = [];
    if (!this.isPlayersTurn()) {
      this.render();
      return;
    }

    if (this.legalTargetsOf(this.selectedSquare).includes(square)) {
      this.playPlayerMove(this.selectedSquare, square);
      return;
    }

    const piece = this.game.get(square);
    const clickedOwnPiece = piece && piece.color === this.playerColor;
    this.selectedSquare = clickedOwnPiece && square !== this.selectedSquare ? square : null;
    this.render();
  }

  isPlayersTurn() {
    return !this.solved && !this.busy && this.game.turn() === this.playerColor;
  }

  async playPlayerMove(from, to) {
    this.busy = true;
    this.selectedSquare = null;
    const promotion = this.isPromotion(from, to) ? await this.choosePromotion() : undefined;
    this.game.move({ from, to, promotion });
    this.render();
    this.checkWithServer();
  }

  isPromotion(from, to) {
    return this.game.moves({ square: from, verbose: true }).some((move) => move.to === to && move.promotion);
  }

  choosePromotion() {
    this.promotionPicker.hidden = false;
    return new Promise((resolve) => {
      this.promotionPicker.onclick = (event) => {
        const button = event.target.closest('button');
        if (!button) return;
        this.promotionPicker.hidden = true;
        resolve(button.dataset.piece);
      };
    });
  }

  async checkWithServer() {
    this.showStatus('Checking...', 'info');
    let answer;
    try {
      answer = await this.askServer();
    } catch (error) {
      this.game.undo();
      this.busy = false;
      this.render();
      this.showStatus('Could not reach the server. Please try that move again.', 'error');
      return;
    }

    if (answer.result === 'wrong') {
      this.showStatus('That is not the move. Try again.', 'error');
      setTimeout(() => this.takeBackWrongMove(), 700);
    } else if (answer.result === 'solved') {
      this.solved = true;
      this.busy = false;
      this.showStatus('Solved! Well played.', 'success');
    } else {
      this.showStatus('Correct! Keep going.', 'success');
      setTimeout(() => this.playOpponentMove(answer.reply), 500);
    }
  }

  async askServer() {
    const response = await fetch(this.checkUrl, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'X-CSRFToken': this.csrfToken },
      body: JSON.stringify({ puzzle_id: this.puzzle.id, moves: this.movesPlayed() }),
    });
    if (!response.ok) throw new Error(`Server answered ${response.status}`);
    return response.json();
  }

  movesPlayed() {
    return this.game.history({ verbose: true }).map((move) => move.from + move.to + (move.promotion || ''));
  }

  takeBackWrongMove() {
    this.game.undo();
    this.busy = false;
    this.render();
  }

  playOpponentMove(uci) {
    this.game.move({ from: uci.slice(0, 2), to: uci.slice(2, 4), promotion: uci[4] });
    this.busy = false;
    this.render();
  }

  flipBoard() {
    this.orientation = this.orientation === 'w' ? 'b' : 'w';
    this.render();
  }

  render() {
    const legalTargets = this.legalTargetsOf(this.selectedSquare);
    const lastMove = this.lastMoveSquares();
    const kingInCheck = this.game.in_check() ? this.kingSquare(this.game.turn()) : null;

    this.squaresElement.innerHTML = '';
    this.squaresInViewOrder().forEach((square, index) => {
      const piece = this.game.get(square);
      const cell = document.createElement('div');
      cell.className = `puzzle-square ${this.isDarkSquare(square) ? 'dark' : 'light'}`;

      if (lastMove.includes(square)) cell.classList.add('last-move');
      if (square === this.selectedSquare) cell.classList.add('selected');
      if (square === kingInCheck) cell.classList.add('in-check');
      if (legalTargets.includes(square)) cell.classList.add(piece ? 'capture-target' : 'move-target');

      if (piece) {
        const pieceElement = document.createElement('div');
        pieceElement.className = `puzzle-piece ${piece.color === 'w' ? 'white' : 'black'} ${PIECE_NAMES[piece.type]}`;
        cell.append(pieceElement);
      }

      const isLeftColumn = index % 8 === 0;
      const isBottomRow = index >= 56;
      if (isLeftColumn) cell.append(this.coordinateLabel('rank', square[1]));
      if (isBottomRow) cell.append(this.coordinateLabel('file', square[0]));

      this.squaresElement.append(cell);
    });

    this.renderDrawings();
  }

  coordinateLabel(kind, text) {
    const label = document.createElement('span');
    label.className = `coordinate ${kind}`;
    label.textContent = text;
    return label;
  }

  squaresInViewOrder() {
    const files = this.orientation === 'w' ? 'abcdefgh' : 'hgfedcba';
    const ranks = this.orientation === 'w' ? '87654321' : '12345678';
    const squares = [];
    for (const rank of ranks) {
      for (const file of files) squares.push(file + rank);
    }
    return squares;
  }

  isDarkSquare(square) {
    const fileNumber = 'abcdefgh'.indexOf(square[0]);
    const rankNumber = Number(square[1]);
    return (fileNumber + rankNumber) % 2 === 1;
  }

  legalTargetsOf(square) {
    if (!square) return [];
    return this.game.moves({ square, verbose: true }).map((move) => move.to);
  }

  lastMoveSquares() {
    const history = this.game.history({ verbose: true });
    if (history.length > 0) {
      const lastMove = history[history.length - 1];
      return [lastMove.from, lastMove.to];
    }
    return [this.puzzle.last_move.slice(0, 2), this.puzzle.last_move.slice(2, 4)];
  }

  kingSquare(color) {
    return this.squaresInViewOrder().find((square) => {
      const piece = this.game.get(square);
      return piece && piece.type === 'k' && piece.color === color;
    });
  }

  drawingColor(event) {
    if (event.shiftKey) return 'red';
    if (event.altKey) return 'blue';
    return 'green';
  }

  toggleDrawing(from, to, color) {
    const existing = this.drawings.find((drawing) => drawing.from === from && drawing.to === to);
    this.drawings = this.drawings.filter((drawing) => drawing !== existing);
    if (!existing || existing.color !== color) this.drawings.push({ from, to, color });
    this.renderDrawings();
  }

  renderDrawings() {
    const arrowheads = Object.entries(DRAWING_COLORS).map(([name, color]) => `
      <marker id="arrowhead-${name}" orient="auto" markerWidth="4" markerHeight="4" refX="2.05" refY="2">
        <path d="M0,0 V4 L3,2 Z" fill="${color}"></path>
      </marker>`).join('');
    const shapes = this.drawings.map((drawing) => (
      drawing.from === drawing.to ? this.circleShape(drawing) : this.arrowShape(drawing)
    )).join('');
    this.drawingsElement.innerHTML = `<defs>${arrowheads}</defs>${shapes}`;
  }

  circleShape({ from, color }) {
    const center = this.squareCenter(from);
    return `<circle cx="${center.x}" cy="${center.y}" r="0.45" fill="none"
      stroke="${DRAWING_COLORS[color]}" stroke-width="0.07"></circle>`;
  }

  arrowShape({ from, to, color }) {
    const start = this.squareCenter(from);
    const end = this.squareCenter(to);
    const length = Math.hypot(end.x - start.x, end.y - start.y);
    const roomForArrowhead = 0.3 / length;
    const stopX = end.x - (end.x - start.x) * roomForArrowhead;
    const stopY = end.y - (end.y - start.y) * roomForArrowhead;
    return `<line x1="${start.x}" y1="${start.y}" x2="${stopX}" y2="${stopY}"
      stroke="${DRAWING_COLORS[color]}" stroke-width="0.16" stroke-linecap="round"
      marker-end="url(#arrowhead-${color})"></line>`;
  }

  squareCenter(square) {
    const index = this.squaresInViewOrder().indexOf(square);
    return { x: (index % 8) + 0.5, y: Math.floor(index / 8) + 0.5 };
  }

  showStatus(text, kind) {
    this.statusElement.textContent = text;
    this.statusElement.className = `puzzle-status ${kind}`;
  }

  colorName(color) {
    return color === 'w' ? 'White' : 'Black';
  }
}

document.addEventListener('DOMContentLoaded', () => {
  const puzzle = JSON.parse(document.getElementById('puzzle-data').textContent);
  new PuzzleBoard(puzzle);
});
