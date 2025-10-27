"""
게임 상태 관리 모듈
오목 게임의 진행 상태, 턴, 타이머를 관리합니다.
"""

import time
from typing import Dict, Optional, Tuple
from omok_logic import OmokBoard, StoneColor


class GameState:
    """게임 상태를 관리하는 클래스"""

    def __init__(self, room_id: str, black_player: str, white_player: str, turn_time_limit: int = 60):
        self.room_id = room_id
        self.board = OmokBoard()

        # 플레이어 매핑 (흑돌/백돌)
        self.black_player = black_player  # 선공
        self.white_player = white_player  # 후공

        # 현재 턴 (흑돌부터 시작)
        self.current_turn = StoneColor.BLACK
        self.current_player = black_player

        # 타이머
        self.turn_time_limit = turn_time_limit  # 초 단위
        self.turn_start_time = time.time()

        # 게임 상태
        self.is_finished = False
        self.winner: Optional[str] = None
        self.winner_color: Optional[StoneColor] = None

    def get_current_player_color(self) -> StoneColor:
        """현재 플레이어의 돌 색상 반환"""
        return self.current_turn

    def get_player_color(self, nickname: str) -> Optional[StoneColor]:
        """플레이어의 돌 색상 반환"""
        if nickname == self.black_player:
            return StoneColor.BLACK
        elif nickname == self.white_player:
            return StoneColor.WHITE
        return None

    def is_player_turn(self, nickname: str) -> bool:
        """해당 플레이어의 차례인지 확인"""
        return nickname == self.current_player

    def place_stone(self, nickname: str, row: int, col: int) -> Tuple[bool, Optional[str]]:
        """
        돌 놓기 시도
        Returns: (성공 여부, 에러 메시지)
        """
        # 턴 확인
        if not self.is_player_turn(nickname):
            return False, "당신의 차례가 아닙니다."

        # 게임 종료 확인
        if self.is_finished:
            return False, "게임이 이미 종료되었습니다."

        # 색상 확인
        player_color = self.get_player_color(nickname)
        if not player_color:
            return False, "플레이어가 아닙니다."

        # 돌 놓기 시도 (쌍삼 체크 포함)
        success = self.board.place_stone(row, col, player_color)
        if not success:
            if player_color == StoneColor.BLACK and self.board.is_double_three(row, col, player_color):
                return False, "쌍삼 금지 위치입니다."
            return False, "해당 위치에 돌을 놓을 수 없습니다."

        # 승리 체크
        winner_color = self.board.check_winner(row, col)
        if winner_color:
            self.is_finished = True
            self.winner_color = winner_color
            self.winner = nickname
            return True, None

        # 턴 전환
        self.switch_turn()

        return True, None

    def switch_turn(self):
        """턴 전환"""
        if self.current_turn == StoneColor.BLACK:
            self.current_turn = StoneColor.WHITE
            self.current_player = self.white_player
        else:
            self.current_turn = StoneColor.BLACK
            self.current_player = self.black_player

        # 타이머 리셋
        self.turn_start_time = time.time()

    def get_remaining_time(self) -> int:
        """남은 시간 (초)"""
        elapsed = time.time() - self.turn_start_time
        remaining = max(0, self.turn_time_limit - int(elapsed))
        return remaining

    def is_time_over(self) -> bool:
        """시간 초과 여부"""
        return self.get_remaining_time() == 0

    def forfeit_by_timeout(self):
        """시간 초과로 패배"""
        self.is_finished = True
        # 현재 플레이어가 패배, 상대방이 승리
        if self.current_player == self.black_player:
            self.winner = self.white_player
            self.winner_color = StoneColor.WHITE
        else:
            self.winner = self.black_player
            self.winner_color = StoneColor.BLACK

    def get_forbidden_positions(self) -> list:
        """금지된 위치 목록 (쌍삼)"""
        return self.board.get_forbidden_positions(self.current_turn)

    def to_dict(self) -> dict:
        """게임 상태를 딕셔너리로 변환"""
        return {
            "room_id": self.room_id,
            "board": self.board.get_board_state(),
            "black_player": self.black_player,
            "white_player": self.white_player,
            "current_turn": self.current_turn.value,
            "current_player": self.current_player,
            "is_finished": self.is_finished,
            "winner": self.winner,
            "winner_color": self.winner_color.value if self.winner_color else None,
            "remaining_time": self.get_remaining_time(),
            "last_move": self.board.get_last_move(),
            "forbidden_positions": self.get_forbidden_positions(),
        }


class GameManager:
    """게임들을 관리하는 매니저 클래스"""

    def __init__(self):
        self.games: Dict[str, GameState] = {}  # room_id -> GameState

    def create_game(self, room_id: str, black_player: str, white_player: str, turn_time_limit: int = 60) -> GameState:
        """새 게임 생성"""
        game = GameState(room_id, black_player, white_player, turn_time_limit)
        self.games[room_id] = game
        return game

    def get_game(self, room_id: str) -> Optional[GameState]:
        """게임 조회"""
        return self.games.get(room_id)

    def delete_game(self, room_id: str) -> bool:
        """게임 삭제"""
        if room_id in self.games:
            del self.games[room_id]
            return True
        return False

    def check_all_timeouts(self) -> list:
        """
        모든 게임의 타임아웃 체크
        Returns: 타임아웃된 게임의 room_id 리스트
        """
        timeout_games = []
        for room_id, game in self.games.items():
            if not game.is_finished and game.is_time_over():
                game.forfeit_by_timeout()
                timeout_games.append(room_id)
        return timeout_games
