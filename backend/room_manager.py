"""
방 관리 모듈
게임 방의 생성, 삭제, 입장, 퇴장을 관리합니다.
"""

import uuid
from typing import Dict, List, Optional
from enum import Enum


class RoomStatus(Enum):
    """방 상태"""
    WAITING = "waiting"  # 대기 중
    PLAYING = "playing"  # 게임 진행 중


class Room:
    """게임 방 정보를 담는 클래스"""

    def __init__(self, room_id: str, room_name: str, creator: str, max_players: int = 2):
        self.room_id = room_id
        self.room_name = room_name
        self.creator = creator
        self.max_players = max_players
        self.status = RoomStatus.WAITING

        # 플레이어 (최대 2명)
        self.players: List[str] = [creator]  # 닉네임 리스트
        # 관전자
        self.spectators: List[str] = []  # 닉네임 리스트
        # 이전 게임 패배자 (다음 게임에서 흑돌)
        self.last_loser: Optional[str] = None
        # 승패 기록 (닉네임 -> {wins: int, losses: int})
        self.win_records: Dict[str, Dict[str, int]] = {}

    def is_full(self) -> bool:
        """방이 가득 찼는지 확인"""
        return len(self.players) >= self.max_players

    def can_start_game(self) -> bool:
        """게임 시작 가능 여부 (플레이어 2명)"""
        return len(self.players) == self.max_players

    def add_player(self, nickname: str) -> bool:
        """플레이어 추가"""
        if self.is_full() or nickname in self.players:
            return False
        self.players.append(nickname)
        return True

    def remove_player(self, nickname: str) -> bool:
        """플레이어 제거"""
        if nickname in self.players:
            self.players.remove(nickname)
            return True
        return False

    def add_spectator(self, nickname: str) -> bool:
        """관전자 추가"""
        if nickname in self.spectators or nickname in self.players:
            return False
        self.spectators.append(nickname)
        return True

    def remove_spectator(self, nickname: str) -> bool:
        """관전자 제거"""
        if nickname in self.spectators:
            self.spectators.remove(nickname)
            return True
        return False

    def get_all_members(self) -> List[str]:
        """방의 모든 멤버 (플레이어 + 관전자)"""
        return self.players + self.spectators

    def is_empty(self) -> bool:
        """방이 비어있는지 확인"""
        return len(self.players) == 0 and len(self.spectators) == 0

    def to_dict(self) -> dict:
        """방 정보를 딕셔너리로 변환 (클라이언트 전송용)"""
        return {
            "room_id": self.room_id,
            "room_name": self.room_name,
            "creator": self.creator,
            "status": self.status.value,
            "players": self.players,
            "spectators": self.spectators,
            "player_count": len(self.players),
            "max_players": self.max_players,
            "is_full": self.is_full(),
            "win_records": self.win_records,
        }


class RoomManager:
    """게임 방을 관리하는 매니저 클래스"""

    def __init__(self):
        self.rooms: Dict[str, Room] = {}  # room_id -> Room

    def create_room(self, room_name: str, creator: str) -> Room:
        """새로운 방 생성"""
        room_id = str(uuid.uuid4())
        room = Room(room_id, room_name, creator)
        self.rooms[room_id] = room
        return room

    def delete_room(self, room_id: str) -> bool:
        """방 삭제"""
        if room_id in self.rooms:
            del self.rooms[room_id]
            return True
        return False

    def get_room(self, room_id: str) -> Optional[Room]:
        """방 조회"""
        return self.rooms.get(room_id)

    def join_room(self, room_id: str, nickname: str, as_spectator: bool = False) -> Optional[Room]:
        """
        방 입장
        as_spectator=True면 관전자로 입장
        Returns: 입장한 Room 객체 또는 None
        """
        room = self.get_room(room_id)
        if not room:
            return None

        if as_spectator:
            if room.add_spectator(nickname):
                return room
        else:
            if room.add_player(nickname):
                return room

        return None

    def leave_room(self, room_id: str, nickname: str) -> bool:
        """
        방 퇴장
        Returns: 성공 여부
        """
        room = self.get_room(room_id)
        if not room:
            return False

        # 플레이어 또는 관전자에서 제거
        room.remove_player(nickname)
        room.remove_spectator(nickname)

        # 방이 비어있으면 자동 삭제
        if room.is_empty():
            self.delete_room(room_id)

        return True

    def get_all_rooms(self) -> List[dict]:
        """모든 방 목록 반환 (딕셔너리 리스트)"""
        return [room.to_dict() for room in self.rooms.values()]

    def get_waiting_rooms(self) -> List[dict]:
        """대기 중인 방 목록만 반환"""
        return [
            room.to_dict()
            for room in self.rooms.values()
            if room.status == RoomStatus.WAITING
        ]

    def find_room_by_user(self, nickname: str) -> Optional[Room]:
        """사용자가 속한 방 찾기"""
        for room in self.rooms.values():
            if nickname in room.get_all_members():
                return room
        return None

    def get_room_count(self) -> int:
        """현재 생성된 방 개수"""
        return len(self.rooms)
