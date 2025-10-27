"""
사용자 세션 관리 모듈
WebSocket 연결 기반으로 사용자 세션을 관리합니다.
"""

from typing import Dict, Optional
from fastapi import WebSocket


class User:
    """사용자 정보를 담는 클래스"""

    def __init__(self, nickname: str, websocket: WebSocket):
        self.nickname = nickname
        self.websocket = websocket
        self.current_room_id: Optional[str] = None
        self.is_spectator: bool = False

    def __repr__(self):
        return f"User(nickname={self.nickname}, room={self.current_room_id})"


class UserManager:
    """사용자 세션을 관리하는 매니저 클래스"""

    def __init__(self):
        # nickname -> User 매핑
        self.users: Dict[str, User] = {}
        # websocket -> nickname 역매핑 (빠른 조회용)
        self.ws_to_nickname: Dict[WebSocket, str] = {}

    def is_nickname_taken(self, nickname: str) -> bool:
        """닉네임 중복 체크"""
        return nickname in self.users

    def add_user(self, nickname: str, websocket: WebSocket) -> bool:
        """
        새로운 사용자 추가
        Returns: 성공 여부
        """
        if self.is_nickname_taken(nickname):
            return False

        user = User(nickname, websocket)
        self.users[nickname] = user
        self.ws_to_nickname[websocket] = nickname
        return True

    def remove_user(self, nickname: str) -> Optional[User]:
        """
        사용자 제거 (연결 해제 시)
        Returns: 제거된 User 객체
        """
        if nickname not in self.users:
            return None

        user = self.users[nickname]
        del self.users[nickname]
        if user.websocket in self.ws_to_nickname:
            del self.ws_to_nickname[user.websocket]

        return user

    def remove_user_by_ws(self, websocket: WebSocket) -> Optional[User]:
        """WebSocket으로 사용자 제거"""
        nickname = self.ws_to_nickname.get(websocket)
        if nickname:
            return self.remove_user(nickname)
        return None

    def get_user(self, nickname: str) -> Optional[User]:
        """닉네임으로 사용자 조회"""
        return self.users.get(nickname)

    def get_user_by_ws(self, websocket: WebSocket) -> Optional[User]:
        """WebSocket으로 사용자 조회"""
        nickname = self.ws_to_nickname.get(websocket)
        if nickname:
            return self.users.get(nickname)
        return None

    def set_user_room(self, nickname: str, room_id: Optional[str], is_spectator: bool = False):
        """사용자의 현재 방 설정"""
        user = self.get_user(nickname)
        if user:
            user.current_room_id = room_id
            user.is_spectator = is_spectator

    def get_all_users(self) -> Dict[str, User]:
        """모든 사용자 반환"""
        return self.users

    def get_user_count(self) -> int:
        """현재 접속 중인 사용자 수"""
        return len(self.users)
