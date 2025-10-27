"""
FastAPI 메인 서버
WebSocket을 통한 실시간 오목 게임 서버
"""

import json
import asyncio
from fastapi import FastAPI, WebSocket, WebSocketDisconnect
from fastapi.staticfiles import StaticFiles
from fastapi.responses import FileResponse
from typing import Dict
import os

from user_manager import UserManager
from room_manager import RoomManager, RoomStatus
from game_manager import GameManager

app = FastAPI(title="Omok Game Server")

# 전역 매니저 인스턴스
user_manager = UserManager()
room_manager = RoomManager()
game_manager = GameManager()


# 프론트엔드 정적 파일 서빙
frontend_path = os.path.join(os.path.dirname(os.path.dirname(__file__)), "frontend")
app.mount("/static", StaticFiles(directory=frontend_path), name="static")


@app.get("/")
async def root():
    """루트 경로 - SPA 애플리케이션"""
    return FileResponse(os.path.join(frontend_path, "index-spa.html"))


async def broadcast_to_room(room_id: str, message: dict, exclude_nickname: str = None):
    """방의 모든 멤버에게 메시지 브로드캐스트"""
    room = room_manager.get_room(room_id)
    if not room:
        return

    for nickname in room.get_all_members():
        if exclude_nickname and nickname == exclude_nickname:
            continue
        user = user_manager.get_user(nickname)
        if user:
            try:
                await user.websocket.send_json(message)
            except:
                pass


async def broadcast_room_list():
    """로비에 있는 모든 사용자에게 방 목록 업데이트 브로드캐스트"""
    rooms = room_manager.get_all_rooms()
    message = {"type": "room_list_update", "rooms": rooms}

    for user in user_manager.get_all_users().values():
        # 방에 속하지 않은 사용자에게만 전송
        if not user.current_room_id:
            try:
                await user.websocket.send_json(message)
            except Exception as e:
                print(f"Failed to send room list to {user.nickname}: {e}")


async def handle_set_nickname(websocket: WebSocket, data: dict) -> dict:
    """닉네임 설정 처리"""
    nickname = data.get("nickname", "").strip()

    if not nickname:
        return {"type": "error", "message": "닉네임을 입력해주세요."}

    if len(nickname) > 20:
        return {"type": "error", "message": "닉네임은 20자 이하로 입력해주세요."}

    if user_manager.is_nickname_taken(nickname):
        return {"type": "error", "message": "이미 사용 중인 닉네임입니다."}

    success = user_manager.add_user(nickname, websocket)
    if success:
        return {"type": "nickname_set", "nickname": nickname, "success": True}
    else:
        return {"type": "error", "message": "닉네임 설정에 실패했습니다."}


async def handle_get_rooms(websocket: WebSocket, data: dict) -> dict:
    """방 목록 조회"""
    rooms = room_manager.get_all_rooms()
    return {"type": "room_list", "rooms": rooms}


async def handle_create_room(websocket: WebSocket, data: dict) -> dict:
    """방 생성"""
    user = user_manager.get_user_by_ws(websocket)
    if not user:
        return {"type": "error", "message": "로그인이 필요합니다."}

    room_name = data.get("room_name", "").strip()
    if not room_name:
        return {"type": "error", "message": "방 이름을 입력해주세요."}

    # 기존 방에서 나가기
    if user.current_room_id:
        await handle_leave_room(websocket, {})

    room = room_manager.create_room(room_name, user.nickname)
    user_manager.set_user_room(user.nickname, room.room_id, is_spectator=False)

    await broadcast_room_list()

    return {"type": "room_created", "room": room.to_dict()}


async def handle_join_room(websocket: WebSocket, data: dict) -> dict:
    """방 입장 (플레이어로)"""
    user = user_manager.get_user_by_ws(websocket)
    if not user:
        return {"type": "error", "message": "로그인이 필요합니다."}

    room_id = data.get("room_id")
    if not room_id:
        return {"type": "error", "message": "방 ID가 필요합니다."}

    # 기존 방에서 나가기
    if user.current_room_id:
        await handle_leave_room(websocket, {})

    room = room_manager.join_room(room_id, user.nickname, as_spectator=False)
    if not room:
        return {"type": "error", "message": "방 입장에 실패했습니다. (방이 가득 찼거나 존재하지 않습니다)"}

    user_manager.set_user_room(user.nickname, room.room_id, is_spectator=False)

    # 방의 모든 멤버에게 알림
    await broadcast_to_room(room_id, {
        "type": "player_joined",
        "nickname": user.nickname,
        "room": room.to_dict()
    })

    await broadcast_room_list()

    return {"type": "room_joined", "room": room.to_dict()}


async def handle_spectate_room(websocket: WebSocket, data: dict) -> dict:
    """관전 입장"""
    user = user_manager.get_user_by_ws(websocket)
    if not user:
        return {"type": "error", "message": "로그인이 필요합니다."}

    room_id = data.get("room_id")
    if not room_id:
        return {"type": "error", "message": "방 ID가 필요합니다."}

    # 기존 방에서 나가기
    if user.current_room_id:
        await handle_leave_room(websocket, {})

    room = room_manager.join_room(room_id, user.nickname, as_spectator=True)
    if not room:
        return {"type": "error", "message": "관전 입장에 실패했습니다."}

    user_manager.set_user_room(user.nickname, room.room_id, is_spectator=True)

    # 방의 모든 멤버에게 알림
    await broadcast_to_room(room_id, {
        "type": "spectator_joined",
        "nickname": user.nickname,
        "room": room.to_dict()
    })

    # 게임 중이면 현재 게임 상태 전송
    game = game_manager.get_game(room_id)
    game_state = game.to_dict() if game else None

    return {"type": "spectate_joined", "room": room.to_dict(), "game_state": game_state}


async def handle_join_as_player(websocket: WebSocket, data: dict) -> dict:
    """관전자를 플레이어로 전환"""
    user = user_manager.get_user_by_ws(websocket)
    if not user or not user.current_room_id:
        return {"type": "error", "message": "방에 속해있지 않습니다."}

    room = room_manager.get_room(user.current_room_id)
    if not room:
        return {"type": "error", "message": "방을 찾을 수 없습니다."}

    # 관전자인지 확인
    if user.nickname not in room.spectators:
        return {"type": "error", "message": "관전자만 플레이어로 전환할 수 있습니다."}

    # 빈자리가 있는지 확인
    if room.is_full():
        return {"type": "error", "message": "플레이어 자리가 가득 찼습니다."}

    # 관전자에서 플레이어로 전환
    room.remove_spectator(user.nickname)
    room.add_player(user.nickname)
    user_manager.set_user_room(user.nickname, room.room_id, is_spectator=False)

    # 방의 모든 멤버에게 알림
    await broadcast_to_room(room.room_id, {
        "type": "spectator_to_player",
        "nickname": user.nickname,
        "room": room.to_dict()
    })

    await broadcast_room_list()

    return {"type": "join_as_player_success", "room": room.to_dict()}


async def handle_leave_room(websocket: WebSocket, data: dict) -> dict:
    """방 퇴장"""
    user = user_manager.get_user_by_ws(websocket)
    if not user or not user.current_room_id:
        return {"type": "error", "message": "방에 속해있지 않습니다."}

    room_id = user.current_room_id
    nickname = user.nickname

    # 게임 중이었다면 남은 플레이어가 승리
    game = game_manager.get_game(room_id)
    room = room_manager.get_room(room_id)

    if game and not game.is_finished and room:
        # 나간 사람이 플레이어인지 확인
        if nickname in [game.black_player, game.white_player]:
            # 남은 플레이어 찾기
            remaining_player = game.black_player if nickname == game.white_player else game.white_player

            # 게임 종료 처리
            game.is_finished = True
            game.winner = remaining_player
            game.winner_color = game.get_player_color(remaining_player)

            # 방 상태 변경
            room.status = RoomStatus.WAITING

            # 패배자를 저장 (다음 게임에서 흑돌)
            room.last_loser = nickname

            # 승패 기록 업데이트
            if remaining_player not in room.win_records:
                room.win_records[remaining_player] = {"wins": 0, "losses": 0}
            if nickname not in room.win_records:
                room.win_records[nickname] = {"wins": 0, "losses": 0}

            room.win_records[remaining_player]["wins"] += 1
            room.win_records[nickname]["losses"] += 1

            # 게임 종료 알림
            await broadcast_to_room(room_id, {
                "type": "game_finished",
                "winner": remaining_player,
                "winner_color": game.winner_color.value if game.winner_color else None,
                "reason": "상대방이 퇴장했습니다.",
                "room": room.to_dict()
            })

    # 방장인지 확인
    was_creator = room and room.creator == nickname

    # 나간 사람이 플레이어였는지 확인
    was_player = game and nickname in [game.black_player, game.white_player]

    room_manager.leave_room(room_id, nickname)
    user_manager.set_user_room(nickname, None)

    # 게임 삭제 - 플레이어가 나간 경우에만
    if was_player:
        game_manager.delete_game(room_id)

    # 방의 남은 멤버에게 알림 (업데이트된 방 정보 포함)
    room = room_manager.get_room(room_id)
    if room:
        # 방장이 나갔으면 새 방장 지정 (플레이어 우선, 없으면 관전자)
        if was_creator:
            if len(room.players) > 0:
                room.creator = room.players[0]
            elif len(room.spectators) > 0:
                room.creator = room.spectators[0]
            # 아무도 없으면 방이 자동 삭제됨 (room_manager.leave_room이 처리)

        await broadcast_to_room(room_id, {
            "type": "member_left",
            "nickname": nickname,
            "room": room.to_dict()
        })

    await broadcast_room_list()

    return {"type": "room_left", "success": True}


async def handle_start_game(websocket: WebSocket, data: dict) -> dict:
    """게임 시작"""
    user = user_manager.get_user_by_ws(websocket)
    if not user or not user.current_room_id:
        return {"type": "error", "message": "방에 속해있지 않습니다."}

    room = room_manager.get_room(user.current_room_id)
    if not room:
        return {"type": "error", "message": "방을 찾을 수 없습니다."}

    if not room.can_start_game():
        return {"type": "error", "message": "플레이어가 2명이어야 게임을 시작할 수 있습니다."}

    # 방장만 게임 시작 가능
    if user.nickname != room.creator:
        return {"type": "error", "message": "방장만 게임을 시작할 수 있습니다."}

    # 게임 생성 (이전 게임 패배자가 흑돌, 없으면 첫 번째 플레이어)
    if room.last_loser and room.last_loser in room.players:
        black_player = room.last_loser
        white_player = room.players[0] if room.players[1] == room.last_loser else room.players[1]
    else:
        black_player = room.players[0]
        white_player = room.players[1]
    game = game_manager.create_game(room.room_id, black_player, white_player)

    room.status = RoomStatus.PLAYING

    # 방의 모든 멤버에게 게임 시작 알림 (room 정보 포함)
    await broadcast_to_room(room.room_id, {
        "type": "game_started",
        "game_state": game.to_dict(),
        "room": room.to_dict()
    })

    await broadcast_room_list()

    return {"type": "game_start_success"}


async def handle_place_stone(websocket: WebSocket, data: dict) -> dict:
    """돌 놓기"""
    user = user_manager.get_user_by_ws(websocket)
    if not user or not user.current_room_id:
        return {"type": "error", "message": "게임에 참가하지 않았습니다."}

    game = game_manager.get_game(user.current_room_id)
    if not game:
        return {"type": "error", "message": "진행 중인 게임이 없습니다."}

    row = data.get("row")
    col = data.get("col")

    if row is None or col is None:
        return {"type": "error", "message": "좌표가 필요합니다."}

    success, error_msg = game.place_stone(user.nickname, row, col)

    if not success:
        return {"type": "error", "message": error_msg}

    # 방의 모든 멤버에게 게임 상태 업데이트
    await broadcast_to_room(user.current_room_id, {
        "type": "game_update",
        "game_state": game.to_dict()
    })

    # 게임 종료 처리
    if game.is_finished:
        room = room_manager.get_room(user.current_room_id)
        if room:
            room.status = RoomStatus.WAITING

            # 패배자를 저장 (다음 게임에서 흑돌)
            loser = game.black_player if game.winner == game.white_player else game.white_player
            room.last_loser = loser

            # 승패 기록 업데이트
            if game.winner not in room.win_records:
                room.win_records[game.winner] = {"wins": 0, "losses": 0}
            if loser not in room.win_records:
                room.win_records[loser] = {"wins": 0, "losses": 0}

            room.win_records[game.winner]["wins"] += 1
            room.win_records[loser]["losses"] += 1

        await broadcast_to_room(user.current_room_id, {
            "type": "game_finished",
            "winner": game.winner,
            "winner_color": game.winner_color.value if game.winner_color else None,
            "room": room.to_dict() if room else None
        })

        await broadcast_room_list()

    return {"type": "stone_placed", "success": True}


async def handle_chat(websocket: WebSocket, data: dict) -> dict:
    """채팅 메시지 전송"""
    user = user_manager.get_user_by_ws(websocket)
    if not user or not user.current_room_id:
        return {"type": "error", "message": "방에 속해있지 않습니다."}

    message = data.get("message", "").strip()
    if not message:
        return {"type": "error", "message": "메시지를 입력해주세요."}

    # 방의 모든 멤버에게 채팅 메시지 브로드캐스트
    await broadcast_to_room(user.current_room_id, {
        "type": "chat_message",
        "nickname": user.nickname,
        "message": message
    })

    return {"type": "chat_sent", "success": True}


# WebSocket 이벤트 핸들러 매핑
handlers = {
    "set_nickname": handle_set_nickname,
    "get_rooms": handle_get_rooms,
    "create_room": handle_create_room,
    "join_room": handle_join_room,
    "spectate_room": handle_spectate_room,
    "join_as_player": handle_join_as_player,
    "leave_room": handle_leave_room,
    "start_game": handle_start_game,
    "place_stone": handle_place_stone,
    "chat": handle_chat,
}


@app.websocket("/ws")
async def websocket_endpoint(websocket: WebSocket):
    """WebSocket 연결 엔드포인트"""
    await websocket.accept()

    try:
        while True:
            # 클라이언트로부터 메시지 수신
            raw_data = await websocket.receive_text()
            data = json.loads(raw_data)

            event_type = data.get("type")
            handler = handlers.get(event_type)

            if handler:
                response = await handler(websocket, data)
                await websocket.send_json(response)
            else:
                await websocket.send_json({
                    "type": "error",
                    "message": f"알 수 없는 이벤트 타입: {event_type}"
                })

    except WebSocketDisconnect:
        # 연결 해제 시 처리
        user = user_manager.get_user_by_ws(websocket)
        if user:
            print(f"WebSocket disconnected: {user.nickname}")
            # 방에서 나가기
            if user.current_room_id:
                room_id = user.current_room_id
                nickname = user.nickname

                # 게임 중이었다면 남은 플레이어가 승리
                game = game_manager.get_game(room_id)
                room = room_manager.get_room(room_id)

                if game and not game.is_finished and room:
                    # 나간 사람이 플레이어인지 확인
                    if nickname in [game.black_player, game.white_player]:
                        # 남은 플레이어 찾기
                        remaining_player = game.black_player if nickname == game.white_player else game.white_player

                        # 게임 종료 처리
                        game.is_finished = True
                        game.winner = remaining_player
                        game.winner_color = game.get_player_color(remaining_player)

                        # 방 상태 변경
                        room.status = RoomStatus.WAITING

                        # 패배자를 저장 (다음 게임에서 흑돌)
                        room.last_loser = nickname

                        # 승패 기록 업데이트
                        if remaining_player not in room.win_records:
                            room.win_records[remaining_player] = {"wins": 0, "losses": 0}
                        if nickname not in room.win_records:
                            room.win_records[nickname] = {"wins": 0, "losses": 0}

                        room.win_records[remaining_player]["wins"] += 1
                        room.win_records[nickname]["losses"] += 1

                        # 게임 종료 알림
                        await broadcast_to_room(room_id, {
                            "type": "game_finished",
                            "winner": remaining_player,
                            "winner_color": game.winner_color.value if game.winner_color else None,
                            "reason": "상대방이 퇴장했습니다.",
                            "room": room.to_dict()
                        })

                # 방장인지 확인
                was_creator = room and room.creator == nickname

                room_manager.leave_room(room_id, nickname)
                game_manager.delete_game(room_id)

                # 방의 남은 멤버에게 알림 (업데이트된 방 정보 포함)
                room = room_manager.get_room(room_id)
                if room:
                    # 방장이 나갔으면 새 방장 지정 (플레이어 우선, 없으면 관전자)
                    if was_creator:
                        if len(room.players) > 0:
                            room.creator = room.players[0]
                        elif len(room.spectators) > 0:
                            room.creator = room.spectators[0]
                        # 아무도 없으면 방이 자동 삭제됨 (room_manager.leave_room이 처리)

                    await broadcast_to_room(room_id, {
                        "type": "member_left",
                        "nickname": nickname,
                        "room": room.to_dict()
                    })
                print(f"User {nickname} left room {room_id}")

            # 사용자 제거
            user_manager.remove_user(user.nickname)
            await broadcast_room_list()
            print(f"User {user.nickname} removed from user manager")

    except Exception as e:
        print(f"WebSocket error: {e}")


# 타이머 체크 백그라운드 태스크
async def timer_check_task():
    """주기적으로 타임아웃 체크"""
    while True:
        await asyncio.sleep(1)  # 1초마다 체크
        timeout_games = game_manager.check_all_timeouts()

        for room_id in timeout_games:
            game = game_manager.get_game(room_id)
            if game:
                await broadcast_to_room(room_id, {
                    "type": "game_finished",
                    "winner": game.winner,
                    "reason": "timeout"
                })

                # 방 상태 변경
                room = room_manager.get_room(room_id)
                if room:
                    room.status = RoomStatus.WAITING

                    # 패배자를 저장 (다음 게임에서 흑돌)
                    loser = game.black_player if game.winner == game.white_player else game.white_player
                    room.last_loser = loser

                    await broadcast_room_list()


@app.on_event("startup")
async def startup_event():
    """서버 시작 시 백그라운드 태스크 실행"""
    asyncio.create_task(timer_check_task())


if __name__ == "__main__":
    import uvicorn
    uvicorn.run(app, host="0.0.0.0", port=3006)
