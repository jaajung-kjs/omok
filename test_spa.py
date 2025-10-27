"""SPA 버전 테스트"""
import asyncio
from playwright.async_api import async_playwright

async def test_spa():
    async with async_playwright() as p:
        # 브라우저 시작
        browser = await p.chromium.launch(headless=False)
        
        print("=== 플레이어A 테스트 시작 ===")
        
        # 플레이어A: 첫 번째 탭
        page_a = await browser.new_page()
        await page_a.goto('http://localhost:3006')
        
        # 닉네임 설정
        await page_a.fill('#nicknameInput', '플레이어A')
        await page_a.click('#setNicknameBtn')
        
        # 로비 뷰로 전환 대기 (SPA이므로 URL은 변경되지 않음)
        await page_a.wait_for_selector('#lobbyView[style*="block"]', timeout=3000)
        print("✅ 플레이어A 로비 진입 성공")
        
        # 방 생성
        await page_a.fill('#roomNameInput', 'SPA테스트방')
        await page_a.click('#createRoomBtn')
        
        # 방 뷰로 전환 대기
        await page_a.wait_for_selector('#roomView[style*="block"]', timeout=3000)
        print("✅ 플레이어A 방 생성 성공")
        
        # 잠시 대기
        await asyncio.sleep(2)
        
        print("\n=== 플레이어B 테스트 시작 ===")
        
        # 플레이어B: 새 탭
        page_b = await browser.new_page()
        await page_b.goto('http://localhost:3006')
        
        # 닉네임 설정
        await page_b.fill('#nicknameInput', '플레이어B')
        await page_b.click('#setNicknameBtn')
        
        # 로비 진입 대기
        await page_b.wait_for_selector('#lobbyView[style*="block"]', timeout=3000)
        print("✅ 플레이어B 로비 진입 성공")
        
        # 잠시 대기 후 방 목록 확인
        await asyncio.sleep(1)
        
        # 방 카드 찾기
        room_cards = await page_b.query_selector_all('.room-card')
        print(f"🔍 플레이어B가 본 방 개수: {len(room_cards)}")
        
        if len(room_cards) > 0:
            room_name = await room_cards[0].query_selector('h3')
            room_name_text = await room_name.inner_text()
            print(f"✅ 방 발견: {room_name_text}")
            
            # 방 입장
            await room_cards[0].click()
            
            # 방 뷰로 전환 대기
            await page_b.wait_for_selector('#roomView[style*="block"]', timeout=3000)
            print("✅ 플레이어B 방 입장 성공")
            
            # 잠시 대기
            await asyncio.sleep(2)
            
            # 플레이어A 화면에서 플레이어 목록 확인
            players_a = await page_a.query_selector_all('#playersList .member-item')
            print(f"📋 플레이어A가 본 플레이어 수: {len(players_a)}")
            for i, player in enumerate(players_a):
                player_text = await player.inner_text()
                print(f"  - 플레이어 {i+1}: {player_text}")
            
            # 플레이어B 화면에서 플레이어 목록 확인
            players_b = await page_b.query_selector_all('#playersList .member-item')
            print(f"📋 플레이어B가 본 플레이어 수: {len(players_b)}")
            for i, player in enumerate(players_b):
                player_text = await player.inner_text()
                print(f"  - 플레이어 {i+1}: {player_text}")
            
            if len(players_a) == 2 and len(players_b) == 2:
                print("\n✅✅✅ SPA 테스트 성공! 두 플레이어가 같은 방에 있습니다!")
            else:
                print("\n❌ 플레이어 수가 맞지 않습니다")
            
            # 게임 시작 버튼 확인 (플레이어A가 방장이므로)
            start_btn = await page_a.query_selector('#startGameBtn[style*="block"]')
            if start_btn:
                print("✅ 플레이어A에게 게임 시작 버튼 표시됨")
            
            # 플레이어B 탭 닫기 테스트
            print("\n=== 탭 닫힘 테스트 ===")
            await page_b.close()
            print("🚪 플레이어B 탭 닫힘")
            
            # 잠시 대기
            await asyncio.sleep(2)
            
            # 플레이어A 화면에서 플레이어 목록 다시 확인
            players_a_after = await page_a.query_selector_all('#playersList .member-item')
            print(f"📋 플레이어B 퇴장 후 플레이어 수: {len(players_a_after)}")
            
            if len(players_a_after) == 1:
                print("✅ 탭 닫힘 시 정상적으로 방에서 퇴장됨")
            else:
                print("❌ 탭 닫힘 처리 실패")
            
        else:
            print("❌ 방을 찾을 수 없습니다!")
            print("\n=== 디버깅 정보 ===")
            
            # 플레이어A의 현재 뷰 확인
            views = await page_a.query_selector_all('.view')
            for view in views:
                view_id = await view.get_attribute('id')
                style = await view.get_attribute('style')
                print(f"플레이어A - {view_id}: {style}")
        
        # 5초 대기 후 종료
        print("\n5초 후 브라우저를 닫습니다...")
        await asyncio.sleep(5)
        await browser.close()

if __name__ == '__main__':
    asyncio.run(test_spa())
