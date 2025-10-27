"""
오목 게임 로직 모듈
승리 판정, 쌍삼 검사 등 오목 규칙을 구현합니다.
"""

from typing import List, Tuple, Optional
from enum import Enum


class StoneColor(Enum):
    """돌 색상"""
    EMPTY = 0
    BLACK = 1  # 흑돌 (선공)
    WHITE = 2  # 백돌 (후공)


class OmokBoard:
    """오목 게임판 클래스 (15x15)"""

    BOARD_SIZE = 15
    DIRECTIONS = [
        (0, 1),   # 가로 →
        (1, 0),   # 세로 ↓
        (1, 1),   # 대각선 ↘
        (1, -1),  # 대각선 ↙
    ]

    def __init__(self):
        # 0: 빈칸, 1: 흑돌, 2: 백돌
        self.board: List[List[int]] = [[StoneColor.EMPTY.value for _ in range(self.BOARD_SIZE)]
                                        for _ in range(self.BOARD_SIZE)]
        self.move_history: List[Tuple[int, int, int]] = []  # (row, col, color)

    def is_valid_position(self, row: int, col: int) -> bool:
        """좌표가 보드 범위 내인지 확인"""
        return 0 <= row < self.BOARD_SIZE and 0 <= col < self.BOARD_SIZE

    def is_empty(self, row: int, col: int) -> bool:
        """해당 위치가 비어있는지 확인"""
        if not self.is_valid_position(row, col):
            return False
        return self.board[row][col] == StoneColor.EMPTY.value

    def place_stone(self, row: int, col: int, color: StoneColor) -> bool:
        """
        돌 놓기
        쌍삼 규칙 체크: 흑돌(BLACK)은 쌍삼 금지
        """
        if not self.is_empty(row, col):
            return False

        # 흑돌인 경우 쌍삼 체크
        if color == StoneColor.BLACK:
            if self.is_double_three(row, col, color):
                return False  # 쌍삼이면 착수 불가

        self.board[row][col] = color.value
        self.move_history.append((row, col, color.value))
        return True

    def count_consecutive(self, row: int, col: int, color: StoneColor, dr: int, dc: int) -> Tuple[int, bool, bool]:
        """
        특정 방향으로 연속된 돌 개수 세기
        Returns: (연속 개수, 왼쪽 열림, 오른쪽 열림)
        """
        count = 1  # 현재 위치 포함
        left_open = False
        right_open = False

        # 정방향으로 카운트
        r, c = row + dr, col + dc
        while self.is_valid_position(r, c) and self.board[r][c] == color.value:
            count += 1
            r += dr
            c += dc
        # 끝이 빈칸이면 열림
        if self.is_valid_position(r, c) and self.board[r][c] == StoneColor.EMPTY.value:
            right_open = True

        # 역방향으로 카운트
        r, c = row - dr, col - dc
        while self.is_valid_position(r, c) and self.board[r][c] == color.value:
            count += 1
            r -= dr
            c -= dc
        # 끝이 빈칸이면 열림
        if self.is_valid_position(r, c) and self.board[r][c] == StoneColor.EMPTY.value:
            left_open = True

        return count, left_open, right_open

    def is_open_three(self, row: int, col: int, color: StoneColor, dr: int, dc: int) -> bool:
        """
        특정 방향에서 열린 3인지 확인
        열린 3: _XXX_ 형태 (양쪽이 열려있고 3개 연속)
        """
        # 임시로 돌을 놓고 체크
        original = self.board[row][col]
        self.board[row][col] = color.value

        count, left_open, right_open = self.count_consecutive(row, col, color, dr, dc)

        # 원상복구
        self.board[row][col] = original

        # 정확히 3개이고 양쪽이 열려있으면 열린 3
        return count == 3 and left_open and right_open

    def is_double_three(self, row: int, col: int, color: StoneColor) -> bool:
        """
        쌍삼(3-3) 체크
        4방향에서 열린 3이 2개 이상이면 쌍삼
        """
        open_three_count = 0

        for dr, dc in self.DIRECTIONS:
            if self.is_open_three(row, col, color, dr, dc):
                open_three_count += 1

        return open_three_count >= 2

    def check_winner(self, row: int, col: int) -> Optional[StoneColor]:
        """
        승리 조건 체크 (5개 연속)
        Returns: 승리한 색상 또는 None
        """
        color_value = self.board[row][col]
        if color_value == StoneColor.EMPTY.value:
            return None

        color = StoneColor(color_value)

        for dr, dc in self.DIRECTIONS:
            count, _, _ = self.count_consecutive(row, col, color, dr, dc)
            if count >= 5:
                return color

        return None

    def get_forbidden_positions(self, color: StoneColor) -> List[Tuple[int, int]]:
        """
        금지된 위치 목록 반환 (쌍삼 위치)
        흑돌만 쌍삼 금지
        """
        if color != StoneColor.BLACK:
            return []

        forbidden = []
        for row in range(self.BOARD_SIZE):
            for col in range(self.BOARD_SIZE):
                if self.is_empty(row, col) and self.is_double_three(row, col, color):
                    forbidden.append((row, col))

        return forbidden

    def get_board_state(self) -> List[List[int]]:
        """현재 보드 상태 반환"""
        return [row[:] for row in self.board]

    def reset(self):
        """보드 초기화"""
        self.board = [[StoneColor.EMPTY.value for _ in range(self.BOARD_SIZE)]
                      for _ in range(self.BOARD_SIZE)]
        self.move_history = []

    def get_last_move(self) -> Optional[Tuple[int, int, int]]:
        """마지막 착수 위치 반환"""
        if self.move_history:
            return self.move_history[-1]
        return None
