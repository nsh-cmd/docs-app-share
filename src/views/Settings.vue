<template>
  <div class="p-8 pb-20 max-w-4xl mx-auto">
    <header class="mb-8">
      <h1 class="text-2xl font-bold text-gray-900">환경 설정</h1>
      <p class="text-sm text-gray-500 mt-1">시스템 기본 정보와 문서 결재 흐름을 관리하세요.</p>
    </header>

    <div class="space-y-6">

      <!-- 설정 탭 전체 가이드 -->
      <section class="bg-white rounded-2xl shadow-sm border border-gray-100 overflow-hidden">
        <div class="px-6 py-4 border-b border-gray-50 bg-gray-50/50 flex items-center justify-between">
          <div>
            <h2 class="font-bold text-gray-800">🧭 설정 탭 사용 가이드</h2>
            <p class="text-xs text-gray-500 mt-0.5">이 페이지의 각 항목을 어떤 순서로, 어떻게 채우면 되는지 안내합니다.</p>
          </div>
          <button @click="guideOpen.overview = !guideOpen.overview" class="text-xs text-blue-600 font-semibold hover:text-blue-800 flex items-center gap-1 transition whitespace-nowrap">
            📖 <span>{{ guideOpen.overview ? '닫기' : '가이드 보기' }}</span>
          </button>
        </div>
        <div v-if="guideOpen.overview" class="p-6 text-xs text-gray-700 leading-relaxed space-y-5">
          <div class="bg-indigo-50/60 border border-indigo-100 rounded-xl px-4 py-3">
            <p class="font-semibold text-indigo-900 mb-1">✅ 권장 설정 순서</p>
            <p class="text-indigo-700">아래 순서대로 진행하면 처음부터 막히지 않고 설정할 수 있습니다. 이미 운영 중이라면 필요한 항목만 골라 수정해도 됩니다.</p>
          </div>

          <ol class="space-y-3">
            <li class="flex gap-3">
              <span class="shrink-0 w-6 h-6 rounded-full bg-blue-100 text-blue-700 font-bold flex items-center justify-center text-[11px]">1</span>
              <div>
                <p class="font-semibold text-gray-800">직원 계정 등록 (사용자 관리 메뉴)</p>
                <p class="text-gray-500">아래 <strong>④ 결재 검토 흐름</strong>에서 검토자를 지정하려면 먼저 <router-link :to="{ name: 'Users' }" class="text-blue-600 underline font-medium">사용자 관리</router-link> 페이지에서 직원 계정을 추가해야 합니다.</p>
              </div>
            </li>
            <li class="flex gap-3">
              <span class="shrink-0 w-6 h-6 rounded-full bg-blue-100 text-blue-700 font-bold flex items-center justify-center text-[11px]">2</span>
              <div>
                <p class="font-semibold text-gray-800">🏢 기관 정보 입력</p>
                <p class="text-gray-500">시설명·시설 유형을 입력하고 저장하세요. 시설명은 사이드바와 로그인 화면 등 앱 전체에 표시됩니다.</p>
              </div>
            </li>
            <li class="flex gap-3">
              <span class="shrink-0 w-6 h-6 rounded-full bg-blue-100 text-blue-700 font-bold flex items-center justify-center text-[11px]">3</span>
              <div>
                <p class="font-semibold text-gray-800">💬 Slack 알림 연동 <span class="text-gray-400 font-normal">(선택)</span></p>
                <p class="text-gray-500">문서 접수·배정·검토 알림을 Slack으로 받으려면 Webhook URL을 등록하세요. 담당자에게 실제 @멘션을 보내려면 Bot 토큰을 추가로 등록하고 <strong>사용자 자동 매칭</strong>을 실행하세요. 각 항목 옆 "매뉴얼 보기"에서 단계별로 안내합니다.</p>
              </div>
            </li>
            <li class="flex gap-3">
              <span class="shrink-0 w-6 h-6 rounded-full bg-blue-100 text-blue-700 font-bold flex items-center justify-center text-[11px]">4</span>
              <div>
                <p class="font-semibold text-gray-800">📜 Google Apps Script / Drive 연동 <span class="text-gray-400 font-normal">(선택)</span></p>
                <p class="text-gray-500">첨부파일을 Google Drive에 자동 업로드하려면 연동이 필요합니다. 연동하지 않아도 앱은 정상 동작하며, 첨부파일 정보만 기록되고 실제 업로드는 생략됩니다.</p>
              </div>
            </li>
            <li class="flex gap-3">
              <span class="shrink-0 w-6 h-6 rounded-full bg-blue-100 text-blue-700 font-bold flex items-center justify-center text-[11px]">5</span>
              <div>
                <p class="font-semibold text-gray-800">📂 문서 분류 시스템 구성</p>
                <p class="text-gray-500">문서 접수 시 선택할 분류 항목을 정리하세요. 사용하지 않는 분류는 삭제 대신 <strong>비활성화</strong>하면 접수 화면 선택지에서만 제외되고 기존 문서 기록은 유지됩니다.</p>
              </div>
            </li>
            <li class="flex gap-3">
              <span class="shrink-0 w-6 h-6 rounded-full bg-blue-100 text-blue-700 font-bold flex items-center justify-center text-[11px]">6</span>
              <div>
                <p class="font-semibold text-gray-800">🔄 결재 검토 흐름 구성</p>
                <p class="text-gray-500">결재 단계를 <strong>필요한 만큼 넣고 뺄 수 있습니다.</strong> 각 단계에 직책 이름과 검토자를 지정하세요 — 직책 이름은 문서·대장·인쇄의 결재란에 그대로 표시됩니다. 문서 배정 시 담당자가 검토자와 동일 인물이면 해당 단계는 자동으로 생략 처리됩니다.</p>
              </div>
            </li>
          </ol>

          <div class="bg-amber-50 border border-amber-100 rounded-xl px-4 py-3 space-y-1">
            <p class="font-semibold text-amber-800">💡 참고</p>
            <ul class="list-disc list-inside space-y-1 text-amber-700">
              <li>이 페이지의 설정은 <strong>즉시 저장 버튼을 눌러야</strong> 반영됩니다. 새로고침 전에 저장을 확인하세요.</li>
              <li>사용자 역할(관리자·접수자·검토자·담당자)과 접수 권한 추가 부여는 이 페이지가 아닌 <router-link :to="{ name: 'Users' }" class="text-amber-800 underline font-semibold">사용자 관리</router-link> 페이지에서 설정합니다.</li>
              <li>각 섹션 우측 상단의 <strong>"매뉴얼 보기"</strong> 버튼을 누르면 그 항목의 상세 설정 방법(스크린샷 없는 텍스트 안내)을 볼 수 있습니다.</li>
            </ul>
          </div>
        </div>
      </section>

      <!-- 기관 정보 설정 -->
      <section class="bg-white rounded-2xl shadow-sm border border-gray-100 overflow-hidden">
        <div class="px-6 py-4 border-b border-gray-50 bg-gray-50/50 flex items-center justify-between">
          <h2 class="font-bold text-gray-800">🏢 기관 정보</h2>
          <button @click="guideOpen.org = !guideOpen.org" class="text-xs text-blue-600 font-semibold hover:text-blue-800 flex items-center gap-1 transition">
            📖 <span>{{ guideOpen.org ? '매뉴얼 닫기' : '매뉴얼 보기' }}</span>
          </button>
        </div>
        <div v-if="guideOpen.org" class="px-6 py-4 bg-blue-50/50 border-b border-blue-100 text-xs text-blue-800 leading-relaxed space-y-1">
          <p class="font-semibold">📋 설정 안내</p>
          <ul class="list-disc list-inside space-y-1 text-blue-700">
            <li><strong>시설명</strong>은 사이드바, 로그인 화면 등 앱 전체에 표시됩니다.</li>
            <li><strong>시설 유형</strong>은 분류 참고용이며 향후 통계에 활용될 수 있습니다.</li>
          </ul>
        </div>
        <div class="p-6 space-y-4">
          <div class="flex gap-4">
            <div class="flex-1">
              <label class="text-xs font-semibold text-gray-600 block mb-1">시설명</label>
              <input v-model="orgName" class="w-full border border-gray-200 rounded-xl px-4 py-2.5 text-sm focus:outline-none focus:ring-2 focus:ring-blue-500" placeholder="시설명을 입력하세요">
            </div>
            <div class="flex-1">
              <label class="text-xs font-semibold text-gray-600 block mb-1">시설 유형</label>
              <select v-model="facilityType" class="w-full border border-gray-200 rounded-xl px-4 py-2.5 text-sm focus:outline-none focus:ring-2 focus:ring-blue-500">
                <option value="">선택하세요</option>
                <option value="장애인거주시설">장애인거주시설</option>
                <option value="노인요양시설">노인요양시설</option>
                <option value="아동복지시설">아동복지시설</option>
                <option value="사회복지관">사회복지관</option>
                <option value="기타">기타</option>
              </select>
            </div>
            <div class="flex-1">
              <label class="text-xs font-semibold text-gray-600 block mb-1">발신 명의 직함 <span class="font-normal text-gray-400">(외부발송 공문 하단)</span></label>
              <input v-model="orgHeadTitle" class="w-full border border-gray-200 rounded-xl px-4 py-2.5 text-sm focus:outline-none focus:ring-2 focus:ring-blue-500" placeholder="예: 원장, 센터장">
              <p class="text-[11px] text-gray-400 mt-1">공문 하단에 「{{ orgName || '시설명' }}{{ orgHeadTitle || '' }}」으로 찍히고 직인이 그 위에 겹칩니다. 비우면 시설명만 나갑니다.</p>
            </div>
          </div>

          <!-- 공문서 머리 로고 (R048) — 인쇄물 맨 위에 찍힌다 -->
          <div class="border-t border-gray-100 pt-4 space-y-3">
            <div class="flex items-center justify-between">
              <p class="text-xs font-bold text-gray-700">🖼 공문서 머리 로고</p>
              <span class="text-[11px] text-gray-400">인쇄물 맨 위에 표시됩니다</span>
            </div>
            <p class="text-[11px] text-gray-500 leading-relaxed">
              시설 로고를 등록하면 인쇄물 머리에 <strong>글자 기관명 대신 로고</strong>가 들어갑니다.
              투명 배경 PNG 를 권장하고, 가로 600px로 자동 축소됩니다.
            </p>
            <p class="text-[11px] text-amber-700 bg-amber-50 border border-amber-100 rounded-lg px-3 py-2 leading-relaxed">
              ⚠️ <strong>직인(도장)은 로고와 자리가 다릅니다.</strong> 로고는 인쇄물 <strong>머리</strong>에,
              직인은 <strong>외부발송 공문의 발신명의</strong>에만 자동으로 찍힙니다(내부문서·수신 공문에는 안 찍힘).
              아래 세 번째 칸(시설 직인)에 올려 주세요.
            </p>

            <div class="flex flex-col md:flex-row gap-4">
              <div v-for="slot in LOGO_SLOTS" :key="slot.key" class="flex-1 border border-gray-200 rounded-xl p-4 space-y-2">
                <p class="text-xs font-semibold text-gray-600">{{ slot.label }} <span class="font-normal text-gray-400">{{ slot.hint }}</span></p>
                <div class="border border-gray-100 rounded-lg bg-gray-50/60 flex items-center justify-center min-h-[72px] p-2">
                  <img v-if="logoOf(slot.key)" :src="logoOf(slot.key)" alt="" class="max-h-14 object-contain">
                  <p v-else class="text-[11px] text-gray-400">등록된 이미지가 없습니다.</p>
                </div>
                <input type="file" accept="image/png,image/jpeg,image/webp" @change="onPickLogo($event, slot.key)"
                  class="block w-full text-xs text-gray-600 file:mr-2 file:py-2 file:px-3 file:rounded-lg file:border-0 file:text-xs file:font-semibold file:bg-blue-50 file:text-blue-700 hover:file:bg-blue-100">
                <button v-if="logoOf(slot.key)" @click="setLogo(slot.key, '')"
                  class="text-[11px] text-red-600 font-semibold hover:text-red-800">이미지 지우기</button>
              </div>
            </div>

            <p v-if="logoError" class="text-xs text-red-600 bg-red-50 border border-red-100 rounded-xl px-4 py-3 leading-relaxed">{{ logoError }}</p>
          </div>

          <!-- 공문서 하단 기관정보 (R034) — 실제 공문 마지막 줄에 그대로 찍힌다 -->
          <div class="border-t border-gray-100 pt-4 space-y-4">
            <div class="flex items-center justify-between">
              <p class="text-xs font-bold text-gray-700">📄 공문서 하단 기관정보</p>
              <span class="text-[11px] text-gray-400">인쇄물 마지막 줄에 그대로 표시됩니다</span>
            </div>

            <div class="flex gap-4">
              <div class="w-32">
                <label class="text-xs font-semibold text-gray-600 block mb-1">우편번호</label>
                <input v-model="orgZipCode" class="w-full border border-gray-200 rounded-xl px-4 py-2.5 text-sm focus:outline-none focus:ring-2 focus:ring-blue-500" placeholder="12345">
              </div>
              <div class="flex-1">
                <label class="text-xs font-semibold text-gray-600 block mb-1">주소</label>
                <input v-model="orgAddress" class="w-full border border-gray-200 rounded-xl px-4 py-2.5 text-sm focus:outline-none focus:ring-2 focus:ring-blue-500" placeholder="예시도 예시시 ○○로 123 (○○동)">
              </div>
            </div>

            <div class="flex gap-4">
              <div class="flex-1">
                <label class="text-xs font-semibold text-gray-600 block mb-1">전화</label>
                <input v-model="orgPhone" class="w-full border border-gray-200 rounded-xl px-4 py-2.5 text-sm focus:outline-none focus:ring-2 focus:ring-blue-500" placeholder="000-000-0000">
              </div>
              <div class="flex-1">
                <label class="text-xs font-semibold text-gray-600 block mb-1">전송 <span class="font-normal text-gray-400">(팩스)</span></label>
                <input v-model="orgFax" class="w-full border border-gray-200 rounded-xl px-4 py-2.5 text-sm focus:outline-none focus:ring-2 focus:ring-blue-500" placeholder="000-000-0001">
              </div>
            </div>

            <div class="flex gap-4">
              <div class="flex-1">
                <label class="text-xs font-semibold text-gray-600 block mb-1">이메일</label>
                <input v-model="orgEmail" class="w-full border border-gray-200 rounded-xl px-4 py-2.5 text-sm focus:outline-none focus:ring-2 focus:ring-blue-500" placeholder="office@example.org">
              </div>
              <div class="flex-1">
                <label class="text-xs font-semibold text-gray-600 block mb-1">홈페이지</label>
                <input v-model="orgHomepage" class="w-full border border-gray-200 rounded-xl px-4 py-2.5 text-sm focus:outline-none focus:ring-2 focus:ring-blue-500" placeholder="https://example.org">
              </div>
              <div class="w-40">
                <label class="text-xs font-semibold text-gray-600 block mb-1">공개구분</label>
                <select v-model="orgDisclosure" class="w-full border border-gray-200 rounded-xl px-4 py-2.5 text-sm focus:outline-none focus:ring-2 focus:ring-blue-500">
                  <option value="">선택 안 함</option>
                  <option value="공개">공개</option>
                  <option value="부분공개">부분공개</option>
                  <option value="비공개">비공개</option>
                </select>
              </div>
            </div>

            <!-- 입력한 값이 인쇄물에 어떻게 나오는지 즉시 보여준다 -->
            <div class="bg-gray-50 border border-gray-100 rounded-xl px-4 py-3">
              <p class="text-[11px] font-semibold text-gray-500 mb-1.5">인쇄물 미리보기</p>
              <p class="text-[12px] text-gray-700 font-mono leading-relaxed whitespace-pre-line">{{ orgFooterPreview }}</p>
            </div>
          </div>

          <button @click="saveOrgInfo" class="bg-blue-600 text-white px-5 py-2.5 rounded-xl text-sm font-semibold hover:bg-blue-700 transition">저장</button>
        </div>
      </section>

      <!-- Slack 연동 -->
      <section class="bg-white rounded-2xl shadow-sm border border-gray-100 overflow-hidden">
        <div class="px-6 py-4 border-b border-gray-50 bg-gray-50/50 flex items-center justify-between">
          <h2 class="font-bold text-gray-800">💬 Slack 알림 연동</h2>
          <button @click="guideOpen.slack = !guideOpen.slack" class="text-xs text-blue-600 font-semibold hover:text-blue-800 flex items-center gap-1 transition">
            📖 <span>{{ guideOpen.slack ? '매뉴얼 닫기' : '매뉴얼 보기' }}</span>
          </button>
        </div>
        <div v-if="guideOpen.slack" class="px-6 py-4 bg-blue-50/50 border-b border-blue-100 text-xs text-blue-800 leading-relaxed space-y-3">
          <div class="space-y-1">
            <p class="font-semibold">① Webhook URL 설정 (채널 알림용)</p>
            <ol class="list-decimal list-inside space-y-1 text-blue-700 ml-2">
              <li><a href="https://api.slack.com/apps" target="_blank" class="underline font-semibold">Slack API 사이트</a> 접속 → <strong>Create New App</strong> → From scratch</li>
              <li>앱 이름 입력 → 워크스페이스 선택</li>
              <li>좌측 <strong>Incoming Webhooks</strong> → <strong>Activate</strong> 토글 ON</li>
              <li><strong>Add New Webhook to Workspace</strong> → 알림 받을 채널 선택</li>
              <li>생성된 <strong>Webhook URL</strong>을 아래에 붙여넣기</li>
            </ol>
          </div>
          <div class="space-y-1 border-t border-blue-100 pt-3">
            <p class="font-semibold">② Bot Token 설정 (멤버 자동 매칭 · @멘션용)</p>
            <ol class="list-decimal list-inside space-y-1 text-blue-700 ml-2">
              <li>위에서 만든 Slack 앱 → 좌측 <strong>OAuth & Permissions</strong> 클릭</li>
              <li><strong>Bot Token Scopes</strong> → <strong>Add an OAuth Scope</strong> 클릭 후
                <code class="bg-blue-100 px-1 rounded mx-0.5">users:read</code>
                <code class="bg-blue-100 px-1 rounded mx-0.5">users:read.email</code> 추가
              </li>
              <li>페이지 상단 <strong>Install to Workspace</strong> → 권한 허용</li>
              <li>생성된 <strong>Bot User OAuth Token</strong>(<code class="bg-blue-100 px-1 rounded">xoxb-...</code>)을 아래에 입력</li>
              <li><strong>사용자 자동 매칭</strong> 버튼 클릭 → 앱 사용자 ↔ Slack 멤버 이메일 자동 매칭</li>
              <li class="text-blue-500">사용자 추가·변경 시 버튼을 다시 클릭하면 재매칭됩니다.</li>
            </ol>
          </div>
        </div>
        <div class="p-6 border-b border-gray-50">
          <label class="text-xs font-semibold text-gray-600 block mb-1">Slack Webhook URL</label>
          <div class="flex gap-2">
            <input v-model="slackWebhookUrl" class="flex-1 border border-gray-200 rounded-xl px-4 py-2.5 text-sm focus:outline-none focus:ring-2 focus:ring-blue-500 font-mono" placeholder="https://hooks.slack.com/services/...">
            <button @click="testSlack" :disabled="!slackWebhookUrl || testingSlack" class="bg-purple-600 text-white px-4 py-2.5 rounded-xl text-sm font-semibold hover:bg-purple-700 disabled:opacity-50 transition whitespace-nowrap">
              {{ testingSlack ? '전송 중...' : '테스트' }}
            </button>
            <button @click="saveSlack" class="bg-blue-600 text-white px-4 py-2.5 rounded-xl text-sm font-semibold hover:bg-blue-700 transition">저장</button>
          </div>
          <p v-if="slackTestResult" class="text-xs mt-2" :class="slackTestResult.ok ? 'text-green-600' : 'text-red-500'">{{ slackTestResult.message }}</p>
        </div>

        <!-- 구글 챗 알림 (채팅방 1곳) -->
        <div class="p-6 border-b border-gray-50">
          <div class="flex items-center justify-between mb-1">
            <label class="text-xs font-semibold text-gray-600">
              구글 챗 Webhook URL <span class="font-normal text-gray-400">(선택 · 채팅방 1곳에 알림)</span>
            </label>
            <button @click="showChatGuide = !showChatGuide" type="button" class="text-[11px] font-semibold text-blue-600 hover:underline">
              {{ showChatGuide ? '매뉴얼 닫기' : '📖 매뉴얼 보기' }}
            </button>
          </div>
          <div v-if="showChatGuide" class="mb-3 bg-blue-50/60 border border-blue-100 rounded-xl p-4 text-xs text-blue-800 space-y-2 leading-relaxed">
            <p class="font-semibold">구글 챗 알림 설정 방법 (5분)</p>
            <ol class="list-decimal list-inside space-y-1 text-blue-700 ml-1">
              <li>구글 챗(chat.google.com)에서 알림을 받을 <strong>스페이스(채팅방)</strong>를 하나 만듭니다. 1:1 대화(DM)에는 만들 수 없습니다.</li>
              <li>스페이스 이름 클릭 → <strong>앱 및 통합</strong> → <strong>Webhook 추가</strong></li>
              <li>이름을 <strong>공문서 알림</strong> 등으로 입력하고 저장</li>
              <li>표시된 <strong>웹훅 URL</strong>을 복사해 아래에 붙여넣고 <strong>저장</strong></li>
              <li><strong>테스트</strong>를 눌러 채팅방에 메시지가 오는지 확인합니다.</li>
            </ol>
            <p class="border-t border-blue-100 pt-2">
              <strong>알아두실 점</strong> — 알림은 <strong>채팅방 전체</strong>로 갑니다.
              슬랙처럼 담당자를 콕 집어 부르는 <strong>개인 멘션은 되지 않습니다</strong>
              (구글 챗은 사람마다 별도 ID 등록이 필요해 이번에는 넣지 않았습니다).
              담당자 이름은 <strong>본문에 글자로</strong> 들어갑니다.
            </p>
            <p class="text-blue-600">슬랙과 구글 챗을 <strong>둘 다 등록하면 두 곳 모두</strong>로 알림이 갑니다. 한 곳만 쓰려면 다른 쪽을 비워 두세요.</p>
            <p class="text-blue-500">웹훅 URL은 <strong>그 주소를 아는 사람이면 누구나 메시지를 보낼 수 있는 값</strong>입니다. 외부에 공유하지 마세요.</p>
          </div>
          <div class="flex gap-2">
            <input v-model="googleChatWebhookUrl" class="flex-1 border border-gray-200 rounded-xl px-4 py-2.5 text-sm focus:outline-none focus:ring-2 focus:ring-blue-500 font-mono" placeholder="https://chat.googleapis.com/v1/spaces/.../messages?key=...&token=...">
            <button @click="testGoogleChat" :disabled="!googleChatWebhookUrl || testingChat" class="bg-purple-600 text-white px-4 py-2.5 rounded-xl text-sm font-semibold hover:bg-purple-700 disabled:opacity-50 transition whitespace-nowrap">
              {{ testingChat ? '전송 중...' : '테스트' }}
            </button>
            <button @click="saveGoogleChat" class="bg-blue-600 text-white px-4 py-2.5 rounded-xl text-sm font-semibold hover:bg-blue-700 transition">저장</button>
          </div>
          <p v-if="chatTestResult" class="text-xs mt-2" :class="chatTestResult.ok ? 'text-green-600' : 'text-red-500'">{{ chatTestResult.message }}</p>
        </div>

        <!-- 슬랙 봇 토큰 + 사용자 자동 매칭 -->
        <div class="p-6 border-b border-gray-50">
          <label class="text-xs font-semibold text-gray-600 block mb-1">
            슬랙 봇 토큰 <span class="font-normal text-gray-400">(검토 흐름 @멘션 알림용)</span>
          </label>
          <div class="flex gap-2">
            <input v-model="slackBotToken" type="password"
              class="flex-1 border border-gray-200 rounded-xl px-4 py-2.5 text-sm focus:outline-none focus:ring-2 focus:ring-blue-500 font-mono"
              placeholder="xoxb-...">
            <button @click="syncSlackUsers" :disabled="!slackBotToken || isSyncing"
              class="bg-emerald-600 text-white px-4 py-2.5 rounded-xl text-sm font-semibold hover:bg-emerald-700 disabled:opacity-50 transition whitespace-nowrap">
              {{ isSyncing ? '매칭 중...' : '사용자 자동 매칭' }}
            </button>
          </div>
          <p v-if="syncResult" class="text-xs mt-2" :class="syncResult.ok ? 'text-green-600' : 'text-red-500'">{{ syncResult.message }}</p>
          <p class="text-[11px] text-gray-400 mt-1.5">앱 사용자 이메일과 Slack 워크스페이스 멤버를 자동 매칭합니다. 사용자 변경 시 다시 클릭하세요.</p>
        </div>

        <!-- 슬랙 알림 메시지 템플릿 에디터 -->
        <div class="p-6 bg-gray-50/30">
          <label class="text-sm font-bold text-gray-800 block mb-3">알림 메시지 템플릿 설정</label>
          
          <div class="flex flex-col lg:flex-row gap-6">
            <div class="flex-1 space-y-3">
              <div class="flex flex-wrap gap-2">
                <button @click="insertVariable('{title}')" class="px-2 py-1 bg-white border border-gray-200 rounded text-xs font-mono text-blue-600 hover:bg-blue-50 transition">+ {title}</button>
                <button @click="insertVariable('{receiptNo}')" class="px-2 py-1 bg-white border border-gray-200 rounded text-xs font-mono text-blue-600 hover:bg-blue-50 transition">+ {receiptNo}</button>
                <button @click="insertVariable('{mention}')" class="px-2 py-1 bg-white border border-indigo-200 rounded text-xs font-mono text-indigo-600 hover:bg-indigo-50 transition" title="Slack @멘션 (사용자 자동 매칭 필요)">+ {mention} ✨</button>
                <button @click="insertVariable('{assigneeName}')" class="px-2 py-1 bg-white border border-gray-200 rounded text-xs font-mono text-blue-600 hover:bg-blue-50 transition">+ {assigneeName}</button>
                <button @click="insertVariable('{senderOrg}')" class="px-2 py-1 bg-white border border-gray-200 rounded text-xs font-mono text-blue-600 hover:bg-blue-50 transition">+ {senderOrg}</button>
                <button @click="insertVariable('{attachments}')" class="px-2 py-1 bg-white border border-gray-200 rounded text-xs font-mono text-blue-600 hover:bg-blue-50 transition">+ {attachments}</button>
              </div>
              <textarea v-model="slackTemplate" ref="slackTemplateInput" rows="5" class="w-full border border-gray-200 rounded-xl px-4 py-3 text-sm focus:outline-none focus:ring-2 focus:ring-blue-500 font-mono" placeholder="템플릿을 입력하세요..."></textarea>
            </div>
            
            <div class="flex-1">
              <p class="text-xs font-semibold text-gray-500 mb-2">👀 미리보기</p>
              <div class="bg-white border border-gray-200 rounded-xl p-4 shadow-sm h-full whitespace-pre-wrap text-sm text-gray-800 font-sans leading-relaxed">
                {{ previewSlackMessage }}
              </div>
            </div>
          </div>
        </div>
      </section>


      <!-- 카테고리 관리 -->
      <!-- 부서 관리 (R044) — 결재선을 부서별로 나누려면 부서명이 먼저 정해져 있어야 한다 -->
      <section class="bg-white rounded-2xl shadow-sm border border-gray-100 overflow-hidden">
        <div class="px-6 py-4 border-b border-gray-50 bg-gray-50/50 flex justify-between items-center">
          <div class="flex items-center gap-4">
            <h2 class="font-bold text-gray-800">🏛 부서 관리</h2>
            <button @click="guideOpen.dept = !guideOpen.dept" class="text-xs text-blue-600 font-semibold hover:text-blue-800 flex items-center gap-1 transition">
              📖 <span>{{ guideOpen.dept ? '닫기' : '매뉴얼' }}</span>
            </button>
          </div>
          <button @click="addDepartment" class="text-blue-600 text-sm font-semibold hover:text-blue-800">+ 새 부서 추가</button>
        </div>
        <div v-if="guideOpen.dept" class="px-6 py-4 bg-blue-50/50 border-b border-blue-100 text-xs text-blue-800 leading-relaxed space-y-1">
          <p class="font-semibold">📋 부서 안내</p>
          <ul class="list-disc list-inside space-y-1 text-blue-700">
            <li>직원의 소속 부서 목록입니다. <strong>사용자 관리</strong>에서 이 목록 중에 고르게 됩니다.</li>
            <li>부서마다 결재권자가 다를 수 있으므로, 결재선을 부서별로 나누려면 여기가 먼저 정리돼야 합니다.</li>
            <li>비활성화한 부서는 <strong>새로 고를 수 없지만</strong>, 이미 그 부서인 직원은 그대로 유지됩니다.</li>
          </ul>
          <div class="bg-amber-50 border border-amber-100 rounded-xl px-4 py-3 text-amber-800">
            <p class="font-semibold">⚠️ 부서 이름은 직원 정보에 <u>글자 그대로</u> 저장됩니다.</p>
            <p class="text-amber-700">이름을 바꾸면 그 부서 직원들의 소속도 <strong>함께 자동으로 바꿔 드립니다.</strong> 안 그러면 이름이 어긋나 결재선이 조용히 안 붙습니다.</p>
          </div>
        </div>
        <div class="p-6">
          <div v-if="departments.length === 0" class="text-center text-sm text-gray-400 py-6">
            등록된 부서가 없습니다. 오른쪽 위 <strong>+ 새 부서 추가</strong>를 눌러 만드세요.
          </div>
          <div class="space-y-2">
            <div v-for="(d, idx) in departments" :key="idx" class="flex items-center justify-between p-3 rounded-xl border border-gray-100 bg-gray-50/50 hover:bg-gray-50 transition gap-3">
              <div class="flex items-center gap-3 flex-1 min-w-0">
                <input v-model="d.name" class="flex-1 min-w-0 bg-transparent text-sm font-medium text-gray-800 border-b border-gray-200 focus:outline-none focus:border-blue-500 pb-1" placeholder="예: 생활재활팀">
                <span class="text-xs text-gray-400 whitespace-nowrap">소속 {{ memberCountOf(d) }}명</span>
              </div>
              <div class="flex items-center gap-3 shrink-0">
                <span class="text-xs font-semibold" :class="d.active ? 'text-green-600' : 'text-gray-400'">{{ d.active ? '활성' : '비활성' }}</span>
                <button @click="d.active = !d.active" class="text-xs font-medium text-gray-500 hover:text-gray-900 underline underline-offset-2">전환</button>
                <button @click="removeDepartment(idx)" class="text-xs font-semibold text-red-500 border border-red-200 rounded-lg px-2 py-1 hover:bg-red-50 transition">빼기</button>
              </div>
            </div>
          </div>

          <!-- 목록에 없는 부서가 직원 정보에 남아 있으면 한 번에 등록하도록 돕는다 (자유 입력 시절의 값 정리) -->
          <div v-if="unregisteredDepartments.length > 0" class="mt-4 bg-amber-50 border border-amber-100 rounded-xl px-4 py-3">
            <p class="text-xs font-semibold text-amber-800 mb-1">목록에 없는 부서를 쓰는 직원이 있습니다</p>
            <p class="text-[11px] text-amber-700 mb-2">{{ unregisteredDepartments.join(' · ') }}</p>
            <button @click="addUnregisteredDepartments" class="text-xs font-semibold bg-amber-100 text-amber-800 px-3 py-1.5 rounded-lg hover:bg-amber-200 transition">목록에 한 번에 추가</button>
          </div>

          <button @click="saveDepartments" class="mt-4 w-full bg-blue-50 text-blue-700 px-5 py-2.5 rounded-xl text-sm font-semibold hover:bg-blue-100 transition">부서 저장</button>
        </div>
      </section>

      <section class="bg-white rounded-2xl shadow-sm border border-gray-100 overflow-hidden">
        <div class="px-6 py-4 border-b border-gray-50 bg-gray-50/50 flex justify-between items-center">
          <div class="flex items-center gap-4">
            <h2 class="font-bold text-gray-800">📂 문서 분류 시스템</h2>
            <button @click="guideOpen.cat = !guideOpen.cat" class="text-xs text-blue-600 font-semibold hover:text-blue-800 flex items-center gap-1 transition">
              📖 <span>{{ guideOpen.cat ? '닫기' : '매뉴얼' }}</span>
            </button>
          </div>
          <button @click="addCategory" class="text-blue-600 text-sm font-semibold hover:text-blue-800">+ 새 분류 추가</button>
        </div>
        <div v-if="guideOpen.cat" class="px-6 py-4 bg-blue-50/50 border-b border-blue-100 text-xs text-blue-800 leading-relaxed space-y-1">
          <p class="font-semibold">📋 문서 분류 안내</p>
          <ul class="list-disc list-inside space-y-1 text-blue-700">
            <li>수신 공문을 분류하기 위한 카테고리 목록입니다.</li>
            <li>비활성화된 분류는 접수 시 선택지에서 제외됩니다.</li>
            <li>분류마다 문서번호가 따로 매겨집니다. 예: 서비스지원 - 6</li>
            <li>연번은 해마다 1번부터 다시 시작합니다.</li>
            <li>분류 이름은 바꿔도 됩니다. 이미 발행된 문서번호는 그대로 남습니다.</li>
            <li>분류마다 <b>보존기간 기본값</b>을 정하면 그 분류로 기안할 때 자동으로 채워집니다 (기안자가 상신 전에 바꿀 수 있어요).</li>
          </ul>
          <div class="bg-amber-50 border border-amber-100 rounded-xl px-4 py-3 text-amber-800">
            <p class="font-semibold">🗑 삭제는 아직 문서가 한 건도 없는 분류만 됩니다.</p>
            <p class="text-amber-700">문서가 발급된 분류를 지우고 같은 이름으로 다시 만들면 그해 번호가 1번부터 다시 시작해 같은 번호가 두 번 생깁니다. 그런 분류는 「비활성」으로 두세요 — 목록에서는 접혀 보이지 않습니다.</p>
          </div>
        </div>
        <div class="p-6">
          <!-- 비활성 분류는 기본 접힘 — 지우지 않아도 목록이 짧아진다 -->
          <div class="space-y-2">
            <div v-for="cat in visibleCategories" :key="cat.code || cat.name" class="flex items-center justify-between p-3 rounded-xl border border-gray-100 bg-gray-50/50 hover:bg-gray-50 transition"
              :class="{ 'opacity-60': !cat.active }">
              <div class="flex items-center gap-3 flex-wrap">
                <span class="text-sm font-medium text-gray-800">{{ cat.name }}</span>
                <span v-if="cat.code" class="text-xs text-gray-400 font-mono">{{ cat.code }}</span>
                <span v-else class="text-xs text-gray-400">저장하면 부여됩니다</span>
                <!-- 보존기간 기본값 (v2.1.62) — 이 분류로 기안하면 자동으로 채워지고, 기안자가 상신 전에 바꿀 수 있다 -->
                <label class="flex items-center gap-1.5 text-xs text-gray-500">
                  보존기간
                  <select v-model="cat.retention" class="border border-gray-200 rounded-lg px-2 py-1 text-xs bg-white focus:outline-none focus:ring-2 focus:ring-blue-500">
                    <option :value="undefined">기본값 없음</option>
                    <option v-for="t in RETENTION_TIERS" :key="t.code" :value="t.code">{{ t.label }}</option>
                  </select>
                </label>
              </div>
              <div class="flex items-center gap-3">
                <span class="text-xs font-semibold" :class="cat.active ? 'text-green-600' : 'text-gray-400'">{{ cat.active ? '활성' : '비활성' }}</span>
                <button @click="cat.active = !cat.active" class="text-xs font-medium text-gray-500 hover:text-gray-900 underline underline-offset-2">전환</button>
                <!-- 삭제 — 문서가 0건인 분류만 실제로 지워진다 (deleteCategory 가 문서·카운터를 확인) -->
                <button @click="deleteCategory(cat)" :disabled="deletingCategory === (cat.code || cat.name)"
                  class="text-xs font-medium text-red-500 hover:text-red-700 underline underline-offset-2 disabled:opacity-50">{{ deletingCategory === (cat.code || cat.name) ? '확인 중' : '삭제' }}</button>
              </div>
            </div>
          </div>
          <button v-if="inactiveCategoryCount > 0" @click="showInactiveCategories = !showInactiveCategories"
            class="mt-3 text-xs font-semibold text-gray-500 hover:text-gray-800 underline underline-offset-2">
            {{ showInactiveCategories ? '비활성 분류 접기' : `비활성 분류 ${inactiveCategoryCount}개 보기` }}
          </button>
          <button @click="saveCategories" class="mt-4 w-full bg-blue-50 text-blue-700 px-5 py-2.5 rounded-xl text-sm font-semibold hover:bg-blue-100 transition">분류 저장 업데이트</button>
        </div>
      </section>

      <!-- 보존기간 기본값 (v2.1.62) — 내부문서는 분류마다(위 목록), 외부발송·수신(접수)은 여기서 하나씩 -->
      <section class="bg-white rounded-2xl shadow-sm border border-gray-100 overflow-hidden" id="retention-settings">
        <div class="px-6 py-4 border-b border-gray-50 bg-gray-50/50 flex justify-between items-center">
          <div class="flex items-center gap-4">
            <h2 class="font-bold text-gray-800">🗄 보존기간 기본값</h2>
            <button @click="guideOpen.ret = !guideOpen.ret" class="text-xs text-blue-600 font-semibold hover:text-blue-800 flex items-center gap-1 transition">
              📖 <span>{{ guideOpen.ret ? '닫기' : '책정기준' }}</span>
            </button>
          </div>
        </div>
        <div v-if="guideOpen.ret" class="px-6 py-4 bg-blue-50/50 border-b border-blue-100 text-xs text-blue-800 leading-relaxed space-y-2">
          <p class="font-semibold">근거: {{ RETENTION_BASIS }}</p>
          <table class="w-full text-left">
            <tbody>
              <tr v-for="t in RETENTION_TIERS" :key="t.code" class="align-top border-t border-blue-100">
                <td class="py-1.5 pr-3 font-bold whitespace-nowrap">{{ t.label }}</td>
                <td class="py-1.5 text-blue-700">{{ t.criteria }}</td>
              </tr>
            </tbody>
          </table>
          <p class="text-blue-700">보존기간은 문서가 완결(접수)된 <b>다음 해 1월 1일</b>부터 셉니다. 예: 2026년에 완결된 3년 보존 문서는 2029년 12월 31일에 만료됩니다.</p>
        </div>
        <div class="p-6 space-y-4">
          <div class="grid grid-cols-1 md:grid-cols-2 gap-4">
            <div>
              <p class="text-xs font-semibold text-gray-600 mb-1.5">외부발송 공문</p>
              <RetentionSelect v-model="retentionOutbound" placeholder="기본값 없음 (기안자가 고름)" />
            </div>
            <div>
              <p class="text-xs font-semibold text-gray-600 mb-1.5">수신(접수) 공문</p>
              <RetentionSelect v-model="retentionInbound" placeholder="기본값 없음 (접수자가 고름)" />
            </div>
          </div>
          <p class="text-xs text-gray-400 leading-relaxed">
            내부문서는 위 <b>문서 분류</b> 목록에서 분류마다 정합니다. 기본값은 기안·접수 화면에 미리 채워지는 값이고, 상신·접수 뒤에는 관리자만 문서 상세에서 바꿀 수 있습니다.
            기본값이 없는 문서는 상신·접수 때 직접 골라야 합니다.
          </p>
          <button @click="saveRetentionDefaults" class="w-full bg-blue-50 text-blue-700 px-5 py-2.5 rounded-xl text-sm font-semibold hover:bg-blue-100 transition">보존기간 기본값 저장</button>
        </div>
      </section>

      <!-- 드라이브 연결 (R067) — 첨부 저장의 정본 경로. 서버가 이 시설 계정 명의(이 앱이 만든 파일만)로
           드라이브 「통합포털 첨부」 폴더에 저장한다. 앱스 스크립트 연동을 대체 -->
      <section class="bg-white rounded-2xl shadow-sm border border-gray-100 overflow-hidden">
        <div class="px-6 py-4 border-b border-gray-50 bg-gray-50/50 flex items-center justify-between">
          <h2 class="font-bold text-gray-800">🔌 드라이브 연결</h2>
          <span v-if="settingsStore.driveConnectedAt" class="text-xs font-semibold text-emerald-600">✅ 연결됨</span>
          <!-- ER-010 — 토큰이 죽었을 때 '연결됨'으로 남아 있으면 원인을 못 찾는다. 서버가 표식을 바꿔 준다 -->
          <span v-else-if="settingsStore.driveAuthBrokenAt" class="text-xs font-semibold text-red-600">⚠️ 연결 끊김 — 다시 연결 필요</span>
          <span v-else class="text-xs font-semibold text-red-500">미연결 — 첨부 업로드 불가</span>
        </div>
        <div class="p-6 space-y-3">
          <div class="text-xs text-gray-500 leading-relaxed space-y-1">
            <p>이 시설의 구글 계정으로 <strong>[계정 연결]을 한 번</strong> 승인하면, 첨부파일이 그 계정 드라이브의 「통합포털 첨부」 폴더에 자동 저장됩니다. 권한 범위는 <strong>이 앱이 만든 파일만</strong>이라 드라이브의 다른 파일에는 접근하지 못합니다.</p>
            <p>예전 첨부 폴더는 드라이브에서 「통합포털 첨부」 안으로 <strong>끌어다 넣으면</strong> 한곳에 모입니다 — 링크는 파일 고유번호로 열리므로 옮겨도 깨지지 않습니다. 다만 <strong>폴더 이름은 바꾸지 마세요</strong> (이름으로 찾기 때문에 새 폴더가 따로 생깁니다).</p>
            <p v-if="settingsStore.driveAuthBrokenAt" class="text-red-600 font-semibold">연동했던 구글 계정의 접근 권한이 사라졌습니다 (계정 철회·삭제·변경). [계정 다시 연결]을 눌러 다시 승인해 주세요. 이전 계정이 만든 폴더는 새 계정에서 보이지 않으므로, 연결 후 「통합포털 첨부」 폴더를 새 계정과 공유해 두시면 좋습니다.</p>
          </div>
          <div class="flex flex-wrap gap-2">
            <button @click="startDriveConnect" :disabled="driveConnecting" class="bg-indigo-600 text-white px-5 py-2.5 rounded-xl text-sm font-semibold hover:bg-indigo-700 transition disabled:opacity-50">
              {{ driveConnecting ? '연결 준비 중…' : (settingsStore.driveConnectedAt ? '계정 다시 연결' : '계정 연결') }}
            </button>
            <button @click="runDriveUploadTest" :disabled="driveTestRunning" class="bg-emerald-600 text-white px-5 py-2.5 rounded-xl text-sm font-semibold hover:bg-emerald-700 transition disabled:opacity-50">
              {{ driveTestRunning ? '시험 중…' : '업로드 시험' }}
            </button>
          </div>
          <div v-if="driveTestResult" class="text-sm rounded-xl px-4 py-3"
            :class="driveTestResult.ok ? 'bg-emerald-50 text-emerald-800' : 'bg-red-50 text-red-700'">
            <p class="whitespace-pre-wrap">{{ driveTestResult.message }}</p>
            <a v-if="driveTestResult.url" :href="driveTestResult.url" target="_blank" class="underline text-emerald-700">업로드된 파일 열기</a>
          </div>
          <!-- OAuth 클라이언트 ID — 전 시설 공용 공개값. superadmin 이 최초 1회만 저장하면 된다 -->
          <div v-if="authStore.isSuperadmin" class="flex flex-col sm:flex-row gap-2 pt-2 border-t border-gray-100">
            <input v-model="driveOauthClientId" placeholder="OAuth 클라이언트 ID (…apps.googleusercontent.com — 공용, 최초 1회)"
              class="flex-1 border border-gray-200 rounded-xl px-4 py-2.5 text-sm focus:outline-none focus:ring-2 focus:ring-blue-500">
            <button @click="saveDriveOauthClientId" class="bg-blue-50 text-blue-700 px-5 py-2.5 rounded-xl text-sm font-semibold hover:bg-blue-100 transition shrink-0">저장</button>
          </div>
        </div>
      </section>

      <!-- 채번 시작 번호 (R062 — 수기 대장 이어받기) -->
      <section class="bg-white rounded-2xl shadow-sm border border-gray-100 overflow-hidden">
        <div class="px-6 py-4 border-b border-gray-50 bg-gray-50/50 flex items-center gap-4">
          <h2 class="font-bold text-gray-800">🔢 문서번호 시작 번호</h2>
          <button @click="guideOpen.startNo = !guideOpen.startNo" class="text-xs text-blue-600 font-semibold hover:text-blue-800 flex items-center gap-1 transition">
            📖 <span>{{ guideOpen.startNo ? '닫기' : '매뉴얼' }}</span>
          </button>
        </div>
        <div v-if="guideOpen.startNo" class="px-6 py-4 bg-blue-50/50 border-b border-blue-100 text-xs text-blue-800 leading-relaxed space-y-1">
          <p class="font-semibold">📋 수기 대장을 이어받을 때 한 번만 쓰는 설정입니다</p>
          <ul class="list-disc list-inside space-y-1 text-blue-700">
            <li>수기 대장에 <strong>마지막으로 쓴 번호</strong>를 입력하면 다음 문서가 그 <strong>+1</strong>번으로 발급됩니다. 예: 47 입력 → 다음 발송이 "시설명-48".</li>
            <li>올해 번호에만 적용됩니다. 내년에는 수기 대장과 똑같이 1번부터 다시 시작합니다.</li>
            <li>번호는 앞으로만 갈 수 있습니다 — 한 번 올리면 <strong>되돌릴 수 없습니다</strong>. (되돌리면 같은 번호가 두 번 발급될 수 있어 시스템이 막습니다)</li>
            <li>이미 발급된 문서의 번호는 바뀌지 않습니다.</li>
          </ul>
        </div>
        <div class="p-6 space-y-3">
          <div class="flex flex-col sm:flex-row sm:items-center gap-2 p-3 rounded-xl border border-gray-100 bg-gray-50/50">
            <span class="text-sm font-medium text-gray-800 sm:w-44 shrink-0">외부발송 공문</span>
            <input v-model.number="startNoOutbound" type="number" min="1" placeholder="마지막으로 쓴 번호"
              class="w-full sm:w-48 border border-gray-200 rounded-xl px-4 py-2.5 text-sm focus:outline-none focus:ring-2 focus:ring-blue-500">
            <button @click="applyStartNo('OUTBOUND', '외부발송 공문', startNoOutbound)"
              class="bg-blue-50 text-blue-700 px-5 py-2.5 rounded-xl text-sm font-semibold hover:bg-blue-100 transition shrink-0">설정</button>
          </div>
          <div class="flex flex-col sm:flex-row sm:items-center gap-2 p-3 rounded-xl border border-gray-100 bg-gray-50/50">
            <select v-model="startNoCategory"
              class="w-full sm:w-44 shrink-0 bg-white border border-gray-200 rounded-xl px-3 py-2.5 text-sm focus:outline-none focus:ring-2 focus:ring-blue-500">
              <option value="">내부문서 분류 선택</option>
              <option v-for="cat in categories.filter(c => c.code && c.active)" :key="cat.code" :value="cat.code">{{ cat.name }}</option>
            </select>
            <input v-model.number="startNoInternal" type="number" min="1" placeholder="마지막으로 쓴 번호"
              class="w-full sm:w-48 border border-gray-200 rounded-xl px-4 py-2.5 text-sm focus:outline-none focus:ring-2 focus:ring-blue-500">
            <button @click="applyStartNoInternal"
              class="bg-blue-50 text-blue-700 px-5 py-2.5 rounded-xl text-sm font-semibold hover:bg-blue-100 transition shrink-0">설정</button>
          </div>
        </div>
      </section>

      <!-- R089 결재 색인 정비 — 옛 문서에 "결재한 사람·지금 차례" 색인을 채우고, 이후엔 어긋남 점검 -->
      <section class="bg-white rounded-2xl shadow-sm border border-gray-100 overflow-hidden">
        <div class="px-6 py-4 border-b border-gray-50 bg-gray-50/50 flex items-center gap-4">
          <h2 class="font-bold text-gray-800">🗂 결재 색인 정비</h2>
          <span class="text-xs font-semibold px-2 py-0.5 rounded-md" :class="indexReady ? 'bg-emerald-50 text-emerald-700' : 'bg-amber-50 text-amber-700'">
            {{ indexReady === null ? '확인 전' : (indexReady ? '색인 사용 중' : '정비 전 (예전 방식으로 조회 중)') }}</span>
        </div>
        <div class="p-6 space-y-3 text-sm text-gray-700">
          <p class="text-xs text-gray-500 leading-relaxed">
            내 문서함이 시설 문서를 전부 읽지 않고 필요한 문서만 골라 읽도록 문서마다 "결재한 사람"과 "지금 차례인 사람"을 적어 둡니다.
            결재선에 이미 저장된 내용을 옮겨 적을 뿐, 결재·날짜·상태는 바꾸지 않습니다. 먼저 [점검]으로 몇 건이 바뀌는지 확인한 뒤 [정비 실행]을 누르세요.
            정비 뒤에도 가끔 [점검]을 눌러 어긋난 문서가 0건인지 확인할 수 있습니다.
          </p>
          <div class="flex gap-2">
            <button @click="runReindex(false)" :disabled="reindexRunning"
              class="bg-gray-50 border border-gray-200 text-gray-700 px-5 py-2.5 rounded-xl text-sm font-semibold hover:bg-gray-100 transition disabled:opacity-50">점검 (미리보기)</button>
            <button @click="runReindex(true)" :disabled="reindexRunning || !reindexPreviewed"
              class="bg-blue-600 text-white px-5 py-2.5 rounded-xl text-sm font-semibold hover:bg-blue-700 transition disabled:opacity-50">정비 실행</button>
          </div>
          <div v-if="reindexResult" class="rounded-xl border border-gray-100 bg-gray-50/60 p-3 text-xs leading-relaxed whitespace-pre-line">{{ reindexResult }}</div>
        </div>
      </section>

      <!-- R093 외부접수 번호 다시 매기기 — 번호가 생기기 전 문서까지 접수일시 순으로 -->
      <section class="bg-white rounded-2xl shadow-sm border border-gray-100 overflow-hidden">
        <div class="px-6 py-4 border-b border-gray-50 bg-gray-50/50">
          <h2 class="font-bold text-gray-800">🔢 외부접수 번호 다시 매기기</h2>
        </div>
        <div class="p-6 space-y-3 text-sm text-gray-700">
          <p class="text-xs text-gray-500 leading-relaxed">
            해마다 그해 접수된 수신 공문 전부를 <b>접수일시 순</b>으로 외부접수-1번부터 다시 매깁니다 (같은 시각이면 접수번호 순).
            이미 번호가 있던 문서의 번호가 바뀌면 <b>이전 번호·바꾼 시각·바꾼 사람</b>이 문서에 남고, 이전 번호로 검색해도 찾아집니다.
            드라이브 폴더와 접수번호는 바뀌지 않습니다. 먼저 [미리보기]로 바뀌는 목록을 확인하세요.
          </p>
          <p class="text-xs text-amber-700 bg-amber-50 border border-amber-100 rounded-lg px-3 py-2">실행하는 동안 누가 새로 접수하면 번호가 겹칠 수 있습니다. 아무도 접수하지 않는 시간에 실행하세요. 겹치면 다시 실행하면 맞춰집니다.</p>
          <div class="flex gap-2">
            <button @click="runRenumber(false)" :disabled="renumRunning"
              class="bg-gray-50 border border-gray-200 text-gray-700 px-5 py-2.5 rounded-xl text-sm font-semibold hover:bg-gray-100 transition disabled:opacity-50">미리보기</button>
            <button @click="runRenumber(true)" :disabled="renumRunning || !renumPreviewed"
              class="bg-blue-600 text-white px-5 py-2.5 rounded-xl text-sm font-semibold hover:bg-blue-700 transition disabled:opacity-50">다시 매기기 실행</button>
          </div>
          <p v-if="renumSummary" class="text-xs leading-relaxed whitespace-pre-line" :class="renumSummary.startsWith('❌') || renumSummary.includes('⚠') ? 'text-amber-700' : 'text-gray-700'">{{ renumSummary }}</p>
          <div v-if="renumRows.length" class="max-h-80 overflow-y-auto border border-gray-100 rounded-xl">
            <table class="w-full text-xs">
              <thead class="bg-gray-50 sticky top-0">
                <tr class="text-gray-500"><th class="px-3 py-2 text-left">접수일시</th><th class="px-3 py-2 text-left">접수번호</th><th class="px-3 py-2 text-left">제목</th><th class="px-3 py-2 text-left">바뀌는 번호</th></tr>
              </thead>
              <tbody class="divide-y divide-gray-50">
                <tr v-for="r in renumRows" :key="r.receiptNo">
                  <td class="px-3 py-1.5 whitespace-nowrap text-gray-500">{{ r.at }}</td>
                  <td class="px-3 py-1.5 font-mono whitespace-nowrap">{{ r.receiptNo }}</td>
                  <td class="px-3 py-1.5 truncate max-w-[220px]">{{ r.title }}</td>
                  <td class="px-3 py-1.5 whitespace-nowrap"><span class="text-gray-400">{{ r.from || '(없음)' }}</span> → <b>{{ r.to }}</b></td>
                </tr>
              </tbody>
            </table>
          </div>
        </div>
      </section>

      <!-- 결재 검토자 흐름 관리 -->
      <section class="bg-white rounded-2xl shadow-sm border border-gray-100 overflow-hidden">
        <div class="px-6 py-4 border-b border-gray-50 bg-gray-50/50 flex items-center justify-between">
          <div class="flex items-center gap-4">
            <h2 class="font-bold text-gray-800">🔄 결재 검토 흐름</h2>
            <button @click="guideOpen.review = !guideOpen.review" class="text-xs text-blue-600 font-semibold hover:text-blue-800 flex items-center gap-1 transition">
              📖 <span>{{ guideOpen.review ? '닫기' : '매뉴얼' }}</span>
            </button>
          </div>
        </div>
        <div v-if="guideOpen.review" class="px-6 py-4 bg-blue-50/50 border-b border-blue-100 text-xs text-blue-800 leading-relaxed space-y-1">
          <p class="font-semibold">📋 검토 흐름 안내</p>
          <ul class="list-disc list-inside space-y-1 text-blue-700">
            <li>문서 접수 후 <strong>담당자 배정 → 1차 → 2차 → 최종 검토</strong> 순서입니다.</li>
            <li><strong>사용자 관리</strong>에서 등록된 직원 목록에서 각 단계의 검토자를 선택합니다.</li>
            <li>검토자가 아직 등록되지 않았다면, 먼저 <strong>사용자 관리</strong>에서 직원을 추가하세요.</li>
          </ul>
        </div>
        <div class="p-6 space-y-4">
          <div class="flex items-center justify-between">
            <p class="text-xs text-gray-500 font-medium">사용자 관리에 등록된 직원 중에서 각 단계의 검토자를 선택하세요.</p>
            <span v-if="registeredUsers.length === 0" class="text-xs text-red-500 font-semibold">⚠️ 등록된 사용자가 없습니다</span>
            <span v-else class="text-xs text-gray-400">등록 직원 {{ registeredUsers.length }}명</span>
          </div>
          <div v-for="(step, idx) in reviewSteps" :key="idx" class="flex items-center gap-4 bg-blue-50/30 p-4 rounded-xl border border-blue-100/50">
            <div class="w-10 h-10 rounded-full bg-blue-100 text-blue-700 flex items-center justify-center font-bold shrink-0">{{ idx + 1 }}</div>
            <div class="flex-1 space-y-2">
              <div class="flex items-center gap-2">
                <input v-model="step.label" class="flex-1 bg-transparent font-medium text-sm text-gray-800 border-b border-gray-200 focus:outline-none focus:border-blue-500 pb-1 placeholder-gray-400" placeholder="직책 예: 실장">
                <button @click="removeReviewStep(idx)" type="button" class="shrink-0 text-xs font-semibold text-red-500 border border-red-200 rounded-lg px-2.5 py-1 hover:bg-red-50 transition">빼기</button>
              </div>
              <select @change="onSelectReviewer($event, idx)" :value="step.email" class="w-full bg-white border border-gray-200 rounded-lg px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-blue-500 transition">
                <option value="">-- 검토자를 선택하세요 --</option>
                <option v-for="user in registeredUsers" :key="user.id" :value="user.email">
                  {{ user.name }} ({{ user.department || '직급 미설정' }}) — {{ user.email }}
                </option>
              </select>
              <div v-if="step.email" class="flex items-center gap-2 text-xs text-gray-500 pl-1">
                <span class="inline-flex items-center gap-1 bg-green-50 text-green-700 px-2 py-0.5 rounded-md font-medium">
                  ✅ {{ step.name }}
                </span>
                <span class="text-gray-400">{{ step.email }}</span>
              </div>
            </div>
          </div>
          <button @click="addReviewStep" type="button" class="w-full border-2 border-dashed border-blue-200 text-blue-600 px-5 py-3 rounded-xl text-sm font-semibold hover:bg-blue-50 transition">＋ 단계 추가</button>
          <p class="text-[11px] text-gray-500 leading-relaxed">
            직책 이름은 <strong>문서·접수대장·인쇄의 결재란에 그대로</strong> 표시됩니다.
            단계를 바꿔도 <strong>이미 접수된 문서는 그대로</strong>입니다 — 문서마다 접수 시점의 결재선을 따로 갖고 있습니다.
          </p>
          <button @click="saveReviewSteps" class="w-full bg-blue-600 text-white px-5 py-3 rounded-xl text-sm font-semibold hover:bg-blue-700 transition shadow-sm mt-2">흐름 설정 저장</button>
        </div>
      </section>

      <!-- 내부문서 결재선 세트 -->
      <section class="bg-white rounded-2xl shadow-sm border border-gray-100 overflow-hidden">
        <div class="px-6 py-4 border-b border-gray-50 bg-gray-50/50 flex items-center justify-between gap-3 flex-wrap">
          <div class="flex items-center gap-4">
            <h2 class="font-bold text-gray-800">📑 내부문서 결재선</h2>
            <button @click="guideOpen.internalFlow = !guideOpen.internalFlow" class="text-xs text-blue-600 font-semibold hover:text-blue-800 flex items-center gap-1 transition">
              📖 <span>{{ guideOpen.internalFlow ? '닫기' : '매뉴얼' }}</span>
            </button>
          </div>
          <button @click="addInternalFlow" class="text-blue-600 text-sm font-semibold hover:text-blue-800">+ 결재선 세트 추가</button>
        </div>
        <div v-if="guideOpen.internalFlow" class="px-6 py-4 bg-blue-50/50 border-b border-blue-100 text-xs text-blue-800 leading-relaxed space-y-2">
          <p class="font-semibold">📋 내부문서 결재선 안내</p>
          <ul class="list-disc list-inside space-y-1 text-blue-700">
            <li>기안자는 결재선을 고칠 수 없고, 여기서 만든 세트 중에서 고르기만 합니다.</li>
            <li>전결은 따로 표시하지 않습니다. 결재선을 짧게 만드는 것으로 표현됩니다. (예: '전결 (국장)')</li>
            <li>세트 이름이 문서에 기록됩니다. 이름은 <strong>필수</strong>이고 <strong>서로 달라야</strong> 합니다.</li>
            <li><strong>기본값</strong>은 하나만 지정됩니다. 새로 지정하면 기존 기본값은 해제됩니다.</li>
          </ul>
          <div class="bg-amber-50 border border-amber-100 rounded-xl px-4 py-3 text-amber-800">
            <p class="font-semibold">⚠️ 단계 이름을 지을 때 주의</p>
            <p class="text-amber-700">단계 이름을 직위·부서명(예: 실장, 사무국)으로 달면, 그 직위를 직급으로 가진 직원이 기안할 때 앞 단계가 자동으로 생략됩니다.</p>
          </div>
        </div>
        <div class="p-6 space-y-4">
          <div class="flex items-center justify-between gap-2 flex-wrap">
            <p class="text-xs text-gray-500 font-medium">문서 성격별로 결재선 세트를 만들어 두세요. 세트마다 단계 수가 달라도 됩니다.</p>
            <span v-if="registeredUsers.length === 0" class="text-xs text-red-500 font-semibold">⚠️ 등록된 사용자가 없습니다</span>
            <span v-else class="text-xs text-gray-400">등록 직원 {{ registeredUsers.length }}명</span>
          </div>

          <p v-if="internalFlows.length === 0" class="text-sm text-gray-400 text-center py-6 border border-dashed border-gray-200 rounded-xl">
            등록된 결재선 세트가 없습니다. 위 <strong>+ 결재선 세트 추가</strong>를 눌러 만드세요.
          </p>

          <div v-for="(flow, fi) in internalFlows" :key="fi" class="border border-gray-200 rounded-xl overflow-hidden">
            <!-- 접힌 요약 줄 — 세트가 여럿이면 화면이 길어지므로 설정이 끝난 세트는 접어 둔다 -->
            <button type="button" @click="flow._open = !flow._open"
                    class="w-full min-h-[48px] px-4 py-3 flex items-center gap-2 text-left transition hover:bg-gray-100"
                    :class="flow._open ? 'bg-gray-100/80 border-b border-gray-200' : 'bg-gray-50/70'">
              <span class="shrink-0 text-[10px] text-gray-400">{{ flow._open ? '▼' : '▶' }}</span>
              <span class="font-semibold text-sm text-gray-800 truncate">{{ flow.name || '(이름 없음)' }}</span>
              <span v-if="flow.isDefault" class="shrink-0 text-[10px] font-semibold text-blue-600 bg-blue-50 px-1.5 py-0.5 rounded-md">★ 기본값</span>
              <span class="ml-auto shrink-0 text-[11px] text-gray-400 truncate max-w-[50%]">{{ flowStepsSummary(flow) }}</span>
            </button>
            <template v-if="flow._open">
            <div class="px-4 py-3 bg-gray-50/70 border-b border-gray-100 space-y-2">
              <input v-model="flow.name" class="w-full bg-white border border-gray-200 rounded-lg px-3 py-2.5 text-sm font-semibold text-gray-800 focus:outline-none focus:ring-2 focus:ring-blue-500 placeholder-gray-400" placeholder="세트 이름 예: 일반 (원장 결재)">
              <div class="flex items-center gap-2 flex-wrap">
                <button @click="setDefaultInternalFlow(fi)" :class="flow.isDefault ? 'bg-blue-600 text-white' : 'bg-white text-gray-500 border border-gray-200 hover:bg-gray-50'" class="px-3 min-h-[44px] rounded-lg text-xs font-semibold transition">
                  {{ flow.isDefault ? '★ 기본값' : '기본값으로 지정' }}
                </button>
                <button @click="removeInternalFlow(fi)" class="px-3 min-h-[44px] rounded-lg text-xs font-semibold text-red-600 bg-white border border-red-100 hover:bg-red-50 transition">세트 삭제</button>
              </div>

              <!-- 적용 부서 (R043) — 부서마다 결재권자가 다르므로 세트를 부서에 묶는다 -->
              <div class="pt-1">
                <p class="text-[11px] font-semibold text-gray-600 mb-1.5">
                  적용 부서
                  <span class="font-normal text-gray-400">— 아무것도 고르지 않으면 <strong>모든 부서</strong>가 쓸 수 있습니다</span>
                </p>
                <div v-if="departmentNames.length === 0" class="text-[11px] text-amber-600">
                  위 <strong>부서 관리</strong>에서 부서를 먼저 등록하세요.
                </div>
                <div v-else class="flex flex-wrap gap-1.5">
                  <button v-for="dn in departmentNames" :key="dn" @click="toggleFlowDepartment(fi, dn)" type="button"
                          class="px-2.5 py-1 rounded-lg text-[11px] font-semibold border transition"
                          :class="(flow.departments || []).includes(dn)
                            ? 'bg-blue-600 text-white border-blue-600'
                            : 'bg-white text-gray-500 border-gray-200 hover:bg-gray-50'">{{ dn }}</button>
                </div>
                <p class="text-[11px] text-gray-400 mt-1">{{ flowScopeLabel(flow) }}</p>
              </div>
            </div>
            <div class="p-4 space-y-2">
              <div v-for="(step, si) in flow.steps" :key="si" class="bg-blue-50/30 p-4 rounded-xl border border-blue-100/50 space-y-2">
                <div class="flex items-center gap-3">
                  <div class="w-10 h-10 rounded-full bg-blue-100 text-blue-700 flex items-center justify-center font-bold shrink-0">{{ si + 1 }}</div>
                  <input v-model="step.label" class="flex-1 min-w-0 bg-transparent font-medium text-sm text-gray-800 border-b border-gray-200 focus:outline-none focus:border-blue-500 pb-1 placeholder-gray-400" placeholder="단계 이름 예: 실장">
                  <button @click="removeInternalStep(fi, si)" class="shrink-0 w-11 h-11 rounded-lg text-gray-400 hover:text-red-600 hover:bg-red-50 transition font-bold" title="단계 삭제">✕</button>
                </div>
                <select @change="onSelectInternalApprover($event, fi, si)" :value="step.email" class="w-full bg-white border border-gray-200 rounded-lg px-3 py-2.5 text-sm focus:outline-none focus:ring-2 focus:ring-blue-500 transition">
                  <option value="">-- 결재자를 선택하세요 --</option>
                  <option v-for="user in registeredUsers" :key="user.id" :value="user.email">
                    {{ user.name }} ({{ user.department || '직급 미설정' }}) — {{ user.email }}
                  </option>
                </select>
                <div v-if="step.email" class="flex items-center gap-2 text-xs text-gray-500 pl-1 flex-wrap">
                  <span class="inline-flex items-center gap-1 bg-green-50 text-green-700 px-2 py-0.5 rounded-md font-medium">
                    ✅ {{ step.name }}
                  </span>
                  <span class="text-gray-400 break-all">{{ step.email }}</span>
                </div>
              </div>
              <button @click="addInternalStep(fi)" class="w-full min-h-[44px] bg-blue-50 text-blue-700 rounded-xl text-sm font-semibold hover:bg-blue-100 transition">+ 단계 추가</button>
            </div>
            </template>
          </div>

          <button @click="saveInternalFlows" class="w-full bg-blue-600 text-white px-5 py-3 rounded-xl text-sm font-semibold hover:bg-blue-700 transition shadow-sm mt-2">결재선 세트 저장</button>
        </div>
      </section>


    </div>
  </div>
</template>

<script setup>
import { ref, reactive, computed, onMounted } from 'vue'
import { app, db } from '../firebase/config'
import { doc, getDoc, setDoc, updateDoc, collection, getDocs, query, where, limit } from 'firebase/firestore'
import { useSettingsStore } from '../store/settings'
import { useAuthStore } from '../store/auth'
import { settingsDocRef, buildOrgFooter } from '../utils/facility'
import { shrinkToPng } from '../utils/image'
import { fetchSlackWorkspaceUsers } from '../utils/slack'
import { sendGoogleChatMessage } from '../utils/notify'
import { setCounterStart } from '../utils/draftUtils'
import { useDialog } from '../composables/useDialog'
import RetentionSelect from '../components/RetentionSelect.vue'
import { RETENTION_TIERS, RETENTION_BASIS, isRetentionCode } from '../utils/retention'

const settingsStore = useSettingsStore()
const authStore = useAuthStore()
const { showAlert, showConfirm, showPrompt } = useDialog()

// ── 일반 설정 ────────────────────────────────────────────────────────
const orgName = ref('')
const facilityType = ref('')
// 발신 명의 직함 (R066) — 외부발송 공문 하단 명의가 「시설명+직함」으로 찍힌다. 시설마다 다르다(원장/센터장…).
const orgHeadTitle = ref('')
// 공문서 하단 기관정보 (R034)
const orgZipCode = ref('')
const orgAddress = ref('')
const orgPhone = ref('')
const orgFax = ref('')
const orgEmail = ref('')
const orgHomepage = ref('')
const orgDisclosure = ref('')

// 공문서 머리 로고 (R048). 규칙과 같은 한도 — 화면에서만 줄이면 우회할 수 있다 (firestore.rules).
// 로고가 커서 orgInfo 문서가 1MB 를 넘으면 **기관 정보 저장 전체가 실패**한다 → 고르는 단계에서 막는다.
const MAX_LOGO_CHARS = 250000
const MAX_LOGO_WIDTH = 600
const logoImage = ref('')
const corpLogoImage = ref('')
const stampImage = ref('')   // 시설 직인 (v2.1 R031) — 외부발송 공문에만 자동 날인
const logoError = ref('')

const LOGO_SLOTS = [
  { key: 'logo', label: '시설 로고', hint: '(크게 · 가운데)' },
  { key: 'corp', label: '법인 로고', hint: '(작게 · 왼쪽)' },
  { key: 'stamp', label: '시설 직인', hint: '(외부발송 공문에만 자동 날인)' }
]
const logoOf = (key) => (key === 'logo' ? logoImage.value : key === 'stamp' ? stampImage.value : corpLogoImage.value)
const setLogo = (key, v) => {
  if (key === 'logo') logoImage.value = v
  else if (key === 'stamp') stampImage.value = v
  else corpLogoImage.value = v
}

const onPickLogo = async (e, key) => {
  logoError.value = ''
  const file = e.target.files?.[0]
  if (!file) return
  try {
    const dataUrl = await shrinkToPng(file, MAX_LOGO_WIDTH)
    if (dataUrl.length >= MAX_LOGO_CHARS) {
      logoError.value = '이미지가 너무 큽니다. 로고 부분만 잘라서 다시 올려 주세요.'
      return
    }
    setLogo(key, dataUrl)
  } catch (err) {
    logoError.value = err?.message || '이미지를 처리하지 못했습니다.'
  } finally {
    e.target.value = ''   // 같은 파일을 다시 고를 수 있어야 한다
  }
}

// 미리보기는 인쇄물과 **같은 함수**로 만든다 — 둘이 갈리면 설정에서 본 것과 다른 게 찍힌다.
const orgFooterPreview = computed(() => {
  const f = buildOrgFooter({
    orgZipCode: orgZipCode.value, orgAddress: orgAddress.value, orgHomepage: orgHomepage.value,
    orgPhone: orgPhone.value, orgFax: orgFax.value, orgEmail: orgEmail.value, orgDisclosure: orgDisclosure.value
  })
  if (f.isEmpty) return '(아직 입력된 기관정보가 없습니다 — 인쇄물 하단이 비어서 나갑니다)'
  return [f.line1, f.line2].filter(Boolean).join('\n')
})
const slackWebhookUrl = ref('')
const googleChatWebhookUrl = ref('')
const slackTemplate = ref('')
const slackBotToken = ref('')
const isSyncing = ref(false)
const syncResult = ref(null)
const driveFolderId = ref('')
const testingSlack = ref(false)
const slackTestResult = ref(null)
const testingChat = ref(false)
const chatTestResult = ref(null)
const showChatGuide = ref(false)
const slackTemplateInput = ref(null)

const guideOpen = reactive({
  overview: true,
  org: false,
  slack: false,
  cat: false,
  ret: false,
  startNo: false,
  dept: false,
  review: false,
  internalFlow: false
})

// ── 드라이브 연결 (G4 관문 시험 — OAuth) ────────────────────────────
// 클라이언트 ID는 공개값이라 전역 설정 문서에 둔다. 시크릿은 서버(Secret Manager)에만 있다.
const driveOauthClientId = ref('')
const driveTestRunning = ref(false)
const driveTestResult = ref(null)
const driveConnecting = ref(false)

const loadDriveOauthClientId = async () => {
  try {
    const snap = await getDoc(doc(db, 'settings', 'driveOauth'))
    if (snap.exists()) driveOauthClientId.value = snap.data().clientId || ''
  } catch (e) { /* 없으면 빈 채로 — 시험 전 단계 */ }
}

const saveDriveOauthClientId = async () => {
  await setDoc(doc(db, 'settings', 'driveOauth'), { clientId: driveOauthClientId.value.trim() }, { merge: true })
  await showAlert('저장 완료', 'OAuth 클라이언트 ID를 저장했습니다.', 'success')
}

// R085 — 동의 URL 은 **서버가** 만든다. 화면이 만들면 state(시설 ID)를 손으로 바꿔
// 남의 시설 연동을 가로챌 수 있다. 서버는 관리자 확인 후 일회용 난수를 state 로 실어 준다.
const startDriveConnect = async () => {
  // 팝업 차단 회피 — 클릭 직후 동기로 빈 창을 먼저 열고, 주소는 서버 응답으로 채운다
  // (await 뒤에 window.open 을 부르면 브라우저가 "사용자 동작이 아니다"로 막는다)
  const win = window.open('', '_blank')
  driveConnecting.value = true
  try {
    const { getFunctions, httpsCallable } = await import('firebase/functions')
    const fn = httpsCallable(getFunctions(app, 'asia-northeast3'), 'drivelinkstart')
    const { data } = await fn({ facilityId: authStore.activeFacilityId })
    if (win) win.location.href = data.url
    else await showAlert('팝업이 막혔습니다', '브라우저가 새 창을 막았습니다. 이 사이트의 팝업을 허용한 뒤 다시 눌러 주세요.', 'error')
  } catch (e) {
    if (win) win.close()
    await showAlert('연결할 수 없음', e.message || String(e), 'error')
  } finally {
    driveConnecting.value = false
  }
}

// ── R093 외부접수 번호 다시 매기기 ──
const renumRunning = ref(false)
const renumPreviewed = ref(false)
const renumSummary = ref('')
const renumRows = ref([])
const runRenumber = async (apply) => {
  if (apply && !(await showConfirm('외부접수 번호 다시 매기기', '미리보기에서 본 대로 번호를 다시 매깁니다. 이전 번호는 문서에 기록으로 남습니다. 실행할까요?'))) return
  renumRunning.value = true
  try {
    const { getFunctions, httpsCallable } = await import('firebase/functions')
    const fn = httpsCallable(getFunctions(app, 'asia-northeast3'), 'renumberinbound', { timeout: 300000 })
    const { data } = await fn({ facilityId: authStore.activeFacilityId, apply })
    const years = (data.years || []).map(y => `${y.year}년 ${y.total}건`).join(' · ')
    if (!apply) {
      renumSummary.value = data.count === 0
        ? `✅ 모든 수신 공문이 이미 접수일시 순 번호입니다. (${years})`
        : `🔎 대상 ${data.total}건 (${years}) 중 ${data.count}건이 바뀝니다 — 새로 받는 문서 ${data.assigned}건, 번호가 바뀌는 문서 ${data.changed}건.${data.count > (data.docs || []).length ? `\n(목록은 앞의 ${data.docs.length}건만 보입니다)` : ''}`
    } else {
      const v = data.verified || {}
      renumSummary.value = v.ok
        ? `✅ ${data.count}건의 번호를 다시 매겼습니다 (${years}). 다음 접수는 마지막 번호 다음부터 이어집니다.`
        : `⚠ 번호는 매겼지만 확인에서 겹친 번호 ${v.duplicates || 0}건·아직 맞지 않은 문서 ${v.remaining || 0}건이 나왔습니다 — 실행 중 새 접수가 들어온 것 같습니다. [미리보기] 후 한 번 더 실행해 주세요.`
    }
    renumRows.value = apply ? [] : (data.docs || [])
    renumPreviewed.value = !apply && data.count > 0
  } catch (e) {
    renumSummary.value = `❌ 실패: ${e.message || e}`
  } finally {
    renumRunning.value = false
  }
}

// ── R089 결재 색인 정비 ──
const indexReady = ref(null)
const reindexRunning = ref(false)
const reindexPreviewed = ref(false)
const reindexResult = ref('')
const loadIndexReady = async () => {
  try {
    const f = await getDoc(doc(db, 'facilities', authStore.activeFacilityId))
    indexReady.value = (f.data()?.approvalIndexVersion || 0) >= 1
  } catch (e) { indexReady.value = false }
}
const runReindex = async (apply) => {
  if (apply && !(await showConfirm('결재 색인 정비', '점검에서 나온 문서에 색인 값을 채웁니다. 결재·날짜·상태는 바뀌지 않습니다. 실행할까요?'))) return
  reindexRunning.value = true
  try {
    const { getFunctions, httpsCallable } = await import('firebase/functions')
    const fn = httpsCallable(getFunctions(app, 'asia-northeast3'), 'reindexapprovals', { timeout: 300000 })
    const { data } = await fn({ facilityId: authStore.activeFacilityId, apply })
    const c = data.counts || {}
    const head = apply ? `✅ 정비 완료 — ${data.count}건에 색인을 채웠습니다.` : `🔎 점검 결과 — 전체 ${data.total}건 중 ${data.count}건이 채워지거나 고쳐질 대상입니다.`
    const detail = `결재한 사람 ${c.approvers || 0} · 마지막 결재 시각 ${c.lastAt || 0} · 수신 공문 차례 ${c.turn || 0} · 내부·발송 차례 ${c.internalTurn || 0}`
    const list = (data.docs || []).slice(0, 10).map(d => `· ${d.no} ${d.title}`).join('\n')
    reindexResult.value = `${head}\n${detail}${list ? '\n\n' + list + (data.count > 10 ? `\n… 외 ${data.count - 10}건` : '') : ''}`
    reindexPreviewed.value = !apply
    indexReady.value = data.indexReady
  } catch (e) {
    reindexResult.value = `❌ 실패: ${e.message || e}`
  } finally {
    reindexRunning.value = false
  }
}

const runDriveUploadTest = async () => {
  driveTestRunning.value = true
  driveTestResult.value = null
  try {
    const { getFunctions, httpsCallable } = await import('firebase/functions')
    const fn = httpsCallable(getFunctions(app, 'asia-northeast3'), 'driveuploadtest')
    const { data } = await fn({ facilityId: authStore.activeFacilityId })
    driveTestResult.value = {
      ok: true,
      url: data.fileUrl,
      message: `✅ 업로드 성공\n파일: ${data.fileName}\n파일 주인: ${data.owner}\n` +
        (data.inFolder ? '시설 드라이브 폴더에 저장됨'
          : data.folderBlocked ? '⚠️ 기존 시설 폴더에는 넣지 못했습니다 (앱이 만든 파일만 접근하는 권한) — 내 드라이브 루트에 저장'
          : '폴더 미설정 — 내 드라이브 루트에 저장')
    }
  } catch (e) {
    driveTestResult.value = { ok: false, message: `❌ 실패: ${e.message || e}` }
  } finally {
    driveTestRunning.value = false
  }
}

// ── 채번 시작 번호 (R062 — 수기 대장 이어받기) ──────────────────────
const startNoOutbound = ref(null)
const startNoCategory = ref('')
const startNoInternal = ref(null)

const applyStartNo = async (code, label, lastUsed) => {
  // setCounterStart도 같은 검사를 하지만, 확인 모달에 "다음 번호"를 찍기 전에 걸러야 한다
  if (!Number.isInteger(lastUsed) || lastUsed < 1) {
    await showAlert('설정할 수 없음', '마지막으로 쓴 번호를 1 이상의 숫자로 입력해 주세요.', 'error')
    return
  }
  const ok = await showConfirm(
    '시작 번호 설정',
    `${label}의 다음 번호가 ${lastUsed + 1}번이 됩니다.\n번호는 앞으로만 갈 수 있어 이 설정은 되돌릴 수 없습니다. 계속할까요?`,
    { type: 'warning', confirmText: '설정' }
  )
  if (!ok) return
  try {
    await setCounterStart(authStore.activeFacilityId, code, lastUsed)
    await showAlert('설정 완료', `${label}의 다음 번호는 ${lastUsed + 1}번입니다.`, 'success')
  } catch (e) {
    await showAlert('설정 실패', e?.message || '시작 번호를 설정하지 못했습니다.', 'error')
  }
}

const applyStartNoInternal = async () => {
  const cat = categories.value.find(c => c.code === startNoCategory.value)
  if (!cat) {
    await showAlert('설정할 수 없음', '내부문서 분류를 먼저 선택해 주세요.', 'error')
    return
  }
  await applyStartNo(cat.code, `내부문서 [${cat.name}]`, startNoInternal.value)
}

const categories = ref([
  { code: 'c1', name: '사무', active: true },
  { code: 'c2', name: '간호/의료', active: true }
])
const reviewSteps = ref([
  { level: 1, label: '실장', email: '', name: '' },
  { level: 2, label: '국장', email: '', name: '' },
  { level: 3, label: '원장', email: '', name: '' }
])

// 사용자 관리에서 등록된 직원 목록
const registeredUsers = ref([])

// ── 부서 관리 (R044) ──
// 부서명은 직원 문서에 **글자 그대로** 저장된다(users.department). 그래서 목록에서 이름을 바꾸면
// 그 부서 직원들의 소속과 어긋나고, 부서 기반 결재선이 **오류 없이 조용히 안 붙는다**.
// → 저장할 때 바뀐 이름을 직원 문서에도 함께 반영한다. (M36 에서 분류가 겪은 것과 같은 함정)
const departments = ref([])
const departmentsLoaded = ref([])   // 저장 시 이름 변경을 알아내기 위한 직전 스냅샷

const memberCountOf = (d) => registeredUsers.value.filter(u => (u.department || '') === (d.name || '')).length

// 결재선 세트의 '적용 부서' 선택지 (R043). 저장된 목록 기준이라, 부서를 새로 추가했으면 먼저 저장해야 보인다.
const departmentNames = computed(() =>
  departmentsLoaded.value.filter(d => d.active).map(d => d.name).filter(Boolean))

// 자유 입력 시절에 들어간 값 중 목록에 없는 것 (마이그레이션 도우미)
const unregisteredDepartments = computed(() => {
  const known = new Set(departments.value.map(d => (d.name || '').trim()).filter(Boolean))
  return [...new Set(registeredUsers.value.map(u => (u.department || '').trim()).filter(Boolean))]
    .filter(name => !known.has(name))
})

const addDepartment = () => departments.value.push({ name: '', active: true })

const addUnregisteredDepartments = () => {
  unregisteredDepartments.value.forEach(name => departments.value.push({ name, active: true }))
}

const removeDepartment = async (idx) => {
  const d = departments.value[idx]
  const n = memberCountOf(d)
  // 소속 직원이 있는 부서를 지우면 그 사람들의 부서가 목록에 없는 값으로 남는다 → 비활성화를 권한다.
  if (n > 0) {
    await showAlert('부서를 지울 수 없음', `'${d.name}' 부서에 직원 ${n}명이 소속돼 있습니다.

지우면 그 직원들의 소속이 목록에 없는 값으로 남습니다.
쓰지 않을 부서라면 '전환'으로 비활성화하세요 (기존 직원은 유지됩니다).`, 'error')
    return
  }
  departments.value.splice(idx, 1)
}

const saveDepartments = async () => {
  const items = departments.value.map(d => ({ name: (d.name || '').trim(), active: !!d.active }))
  if (items.some(d => !d.name)) { await showAlert('저장할 수 없음', '이름이 비어 있는 부서가 있습니다.', 'error'); return }
  const names = items.map(d => d.name)
  const dup = names.find((n, i) => names.indexOf(n) !== i)
  if (dup) { await showAlert('저장할 수 없음', `부서 이름이 중복됩니다: "${dup}"`, 'error'); return }

  // 이름이 바뀐 부서를 찾아 직원 문서까지 함께 갱신한다 (순서가 유지되므로 같은 자리끼리 비교)
  const renames = []
  departmentsLoaded.value.forEach((old, i) => {
    const now = items[i]
    if (now && old.name && now.name && old.name !== now.name) renames.push({ from: old.name, to: now.name })
  })
  if (renames.length > 0) {
    const affected = renames.reduce((sum, r) => sum + registeredUsers.value.filter(u => (u.department || '') === r.from).length, 0)
    const msg = renames.map(r => `  ${r.from} → ${r.to}`).join('\n')
    if (!await showConfirm('부서 이름 변경', `부서 이름이 바뀝니다:
${msg}

이 부서 직원 ${affected}명의 소속도 함께 바꿉니다.
계속할까요?`)) return
    for (const r of renames) {
      const targets = registeredUsers.value.filter(u => (u.department || '') === r.from)
      for (const u of targets) await updateDoc(doc(db, 'users', u.id), { department: r.to })
    }
  }

  await setDoc(settingsDocRef(authStore.activeFacilityId, 'departments'), { items })
  departments.value = items
  departmentsLoaded.value = JSON.parse(JSON.stringify(items))
  await loadRegisteredUsers()
  await showAlert('저장 완료', renames.length > 0 ? '부서를 저장했습니다. (직원 소속도 함께 갱신했습니다)' : '부서를 저장했습니다.', 'success')
}

const loadRegisteredUsers = async () => {
  try {
    const snap = await getDocs(query(collection(db, 'users'), where('facilityId', '==', authStore.activeFacilityId)))
    registeredUsers.value = snap.docs
      .map(d => ({ id: d.id, ...d.data() }))
      .filter(u => u.active) // 활성 사용자만
  } catch (e) {
    console.error('사용자 목록 로드 실패:', e)
  }
}

// 검토자 선택 시 email/name 자동 채움
const onSelectReviewer = (event, stepIdx) => {
  const selectedEmail = event.target.value
  const step = reviewSteps.value[stepIdx]
  if (!selectedEmail) {
    step.email = ''
    step.name = ''
    return
  }
  const user = registeredUsers.value.find(u => u.email === selectedEmail)
  if (user) {
    step.email = user.email
    step.name = user.name
  }
}

// ── 내부문서 결재선 세트 (수신 공문 검토 흐름과 별개) ──────────────
const internalFlows = ref([])

const addInternalFlow = () => {
  internalFlows.value.push({
    name: '',
    isDefault: internalFlows.value.length === 0,
    departments: [],   // 비우면 전 부서 공용 (R043)
    steps: [{ level: 1, label: '', email: '', name: '' }],
    _open: true        // 화면 전용 접기 상태 — 저장 시 cleaned 에서 걸러져 Firestore 에는 안 남는다
  })
}

// 접힌 세트의 요약 한 줄 (예: "담당 → 실장 → 원장 · 3단계")
const flowStepsSummary = (flow) => {
  const steps = flow.steps || []
  const labels = steps.map(s => (s.label || s.name || '').trim()).filter(Boolean)
  const count = `${steps.length}단계`
  return labels.length > 0 ? `${labels.join(' → ')} · ${count}` : count
}

// ── 적용 부서 (R043) ──
// 부서마다 실장·국장이 다르므로 세트를 부서에 묶는다.
// 비워 두면 전 부서 공용 — 기존 세트(이 기능 이전에 만든 것)가 그대로 동작하게 하는 하위호환이기도 하다.
const toggleFlowDepartment = (flowIdx, dept) => {
  const flow = internalFlows.value[flowIdx]
  if (!Array.isArray(flow.departments)) flow.departments = []
  const i = flow.departments.indexOf(dept)
  if (i === -1) flow.departments.push(dept)
  else flow.departments.splice(i, 1)
}

const flowScopeLabel = (flow) => {
  const d = (flow.departments || []).filter(Boolean)
  return d.length === 0 ? '모든 부서가 이 결재선을 쓸 수 있습니다.' : `${d.join(' · ')} 부서만 이 결재선을 씁니다.`
}

const removeInternalFlow = async (flowIdx) => {
  const flow = internalFlows.value[flowIdx]
  if (!await showConfirm('세트 삭제', `결재선 세트 "${flow.name || '(이름 없음)'}"을 삭제할까요?`)) return
  internalFlows.value.splice(flowIdx, 1)
}

const setDefaultInternalFlow = (flowIdx) => {
  internalFlows.value.forEach((f, i) => { f.isDefault = i === flowIdx })
}

const addInternalStep = (flowIdx) => {
  const steps = internalFlows.value[flowIdx].steps
  steps.push({ level: steps.length + 1, label: '', email: '', name: '' })
}

const removeInternalStep = async (flowIdx, stepIdx) => {
  if (!await showConfirm('단계 삭제', '이 단계를 삭제할까요?')) return
  internalFlows.value[flowIdx].steps.splice(stepIdx, 1)
}

// 결재자 선택 시 email/name 자동 채움 (세트 인덱스가 필요해 별도 핸들러)
const onSelectInternalApprover = (event, flowIdx, stepIdx) => {
  const selectedEmail = event.target.value
  const step = internalFlows.value[flowIdx].steps[stepIdx]
  if (!selectedEmail) {
    step.email = ''
    step.name = ''
    return
  }
  const user = registeredUsers.value.find(u => u.email === selectedEmail)
  if (user) {
    step.email = user.email
    step.name = user.name
  }
}

const saveInternalFlows = async () => {
  const names = []
  for (const flow of internalFlows.value) {
    const name = (flow.name || '').trim()
    if (!name) {
      flow._open = true   // 접힌 세트의 문제는 보이지 않으므로 펼쳐서 보여준다
      await showAlert('저장할 수 없음', '이름이 없는 결재선 세트가 있습니다. 세트 이름은 문서에 기록되므로 반드시 입력해야 합니다.', 'error')
      return
    }
    if (names.includes(name)) {
      flow._open = true
      await showAlert('저장할 수 없음', `결재선 세트 이름이 중복됩니다: "${name}"\n이름으로 세트를 구분하므로 서로 다른 이름을 사용하세요.`, 'error')
      return
    }
    names.push(name)
    if (!flow.steps || flow.steps.length === 0) {
      flow._open = true
      await showAlert('저장할 수 없음', `"${name}" 세트에 단계가 없습니다. 단계를 최소 1개 추가하세요.`, 'error')
      return
    }
    if (flow.steps.some(s => !(s.email || '').trim())) {
      flow._open = true
      await showAlert('저장할 수 없음', `"${name}" 세트에 결재자가 선택되지 않은 단계가 있습니다. 모든 단계에서 결재자를 선택하세요.`, 'error')
      return
    }
  }

  // level을 1..n으로 재계산
  const cleaned = internalFlows.value.map(flow => ({
    name: flow.name.trim(),
    isDefault: !!flow.isDefault,
    // 지워진 부서가 세트에 남아 있으면 아무도 못 쓰는 세트가 된다 → 저장할 때 현재 목록만 남긴다
    departments: (flow.departments || []).filter(d => departmentNames.value.includes(d)),
    steps: flow.steps.map((s, i) => ({
      level: i + 1,
      label: (s.label || '').trim(),
      email: s.email,
      name: s.name || ''
    }))
  }))

  // 기본값은 하나만 유지 (없으면 첫 세트를 조용히 기본값으로)
  let hasDefault = false
  cleaned.forEach(f => {
    if (f.isDefault && !hasDefault) hasDefault = true
    else f.isDefault = false
  })
  if (!hasDefault && cleaned.length > 0) cleaned[0].isDefault = true

  // ⚠️ merge:true — 같은 문서의 기존 steps(수신 공문 검토 흐름)를 지우지 않기 위함
  await setDoc(
    settingsDocRef(authStore.activeFacilityId, 'reviewFlow'),
    { flows: cleaned },
    { merge: true }
  )
  internalFlows.value = cleaned
  await showAlert('저장 완료', '내부문서 결재선을 저장했습니다.', 'success')
}

const loadSettings = async () => {
  try {
    const orgSnap = await getDoc(settingsDocRef(authStore.activeFacilityId, 'orgInfo'))
    if (orgSnap.exists()) {
      const data = orgSnap.data()
      orgName.value = data.name || ''
      facilityType.value = data.facilityType || ''
      orgHeadTitle.value = data.orgHeadTitle || ''
      orgZipCode.value = data.orgZipCode || ''
      orgAddress.value = data.orgAddress || ''
      orgPhone.value = data.orgPhone || ''
      orgFax.value = data.orgFax || ''
      orgEmail.value = data.orgEmail || ''
      orgHomepage.value = data.orgHomepage || ''
      orgDisclosure.value = data.orgDisclosure || ''
      logoImage.value = data.logoImage || ''
      corpLogoImage.value = data.corpLogoImage || ''
      stampImage.value = data.stampImage || ''
      slackWebhookUrl.value = data.slackWebhookUrl || ''
      googleChatWebhookUrl.value = data.googleChatWebhookUrl || ''
      slackTemplate.value = data.slackTemplate || '🔔 새로운 문서가 배정되었습니다!\n- 문서제목: {title}\n- 접수번호: {receiptNo}\n- 담당자: {mention}'
      slackBotToken.value = data.slackBotToken || ''
      driveFolderId.value = data.driveFolderId || ''
    }

    const deptSnap = await getDoc(settingsDocRef(authStore.activeFacilityId, 'departments'))
    if (deptSnap.exists() && Array.isArray(deptSnap.data().items)) {
      departments.value = deptSnap.data().items
      departmentsLoaded.value = JSON.parse(JSON.stringify(deptSnap.data().items))
    }
    const catSnap = await getDoc(settingsDocRef(authStore.activeFacilityId, 'categories'))
    if (catSnap.exists() && catSnap.data().items) {
      categories.value = catSnap.data().items
    }
    // 보존기간 기본값 — 외부발송·수신 (v2.1.62). 내부문서는 분류(items[].retention)
    const retSnap = await getDoc(settingsDocRef(authStore.activeFacilityId, 'retention'))
    retentionOutbound.value = retSnap.exists() ? (retSnap.data().outbound || '') : ''
    retentionInbound.value = retSnap.exists() ? (retSnap.data().inbound || '') : ''

    const flowSnap = await getDoc(settingsDocRef(authStore.activeFacilityId, 'reviewFlow'))
    if (flowSnap.exists() && flowSnap.data().steps) {
      reviewSteps.value = flowSnap.data().steps
    }
    if (flowSnap.exists() && Array.isArray(flowSnap.data().flows)) {
      internalFlows.value = flowSnap.data().flows
    }
  } catch(e) {
    console.error(e)
  }
}

const saveOrgInfo = async () => {
  const orgRef = settingsDocRef(authStore.activeFacilityId, 'orgInfo')
  const snap = await getDoc(orgRef)
  const existing = snap.exists() ? snap.data() : {}
  await setDoc(orgRef, {
    ...existing,
    name: orgName.value,
    facilityType: facilityType.value,
    orgHeadTitle: orgHeadTitle.value.trim(),
    orgZipCode: orgZipCode.value.trim(),
    orgAddress: orgAddress.value.trim(),
    orgPhone: orgPhone.value.trim(),
    orgFax: orgFax.value.trim(),
    orgEmail: orgEmail.value.trim(),
    orgHomepage: orgHomepage.value.trim(),
    orgDisclosure: orgDisclosure.value,
    logoImage: logoImage.value,
    corpLogoImage: corpLogoImage.value,
    stampImage: stampImage.value
  })
  // 전역 스토어 갱신
  await settingsStore.loadFacilitySettings(authStore.activeFacilityId)
  await showAlert('저장 완료', '기관 정보를 저장했습니다.', 'success')
}

const saveSlack = async () => {
  const orgRef = settingsDocRef(authStore.activeFacilityId, 'orgInfo')
  const snap = await getDoc(orgRef)
  const existing = snap.exists() ? snap.data() : {}
  await setDoc(orgRef, {
    ...existing,
    slackWebhookUrl: slackWebhookUrl.value.trim(),
    slackTemplate: slackTemplate.value
  })
  await settingsStore.loadFacilitySettings(authStore.activeFacilityId)
  await showAlert('저장 완료', 'Slack 설정을 저장했습니다.', 'success')
}

const insertVariable = (variable) => {
  if (!slackTemplateInput.value) {
    slackTemplate.value += variable
    return
  }
  const el = slackTemplateInput.value
  const start = el.selectionStart
  const end = el.selectionEnd
  slackTemplate.value = slackTemplate.value.substring(0, start) + variable + slackTemplate.value.substring(end)
  
  setTimeout(() => {
    el.selectionStart = el.selectionEnd = start + variable.length
    el.focus()
  }, 10)
}

const previewSlackMessage = computed(() => {
  let text = slackTemplate.value || ''
  text = text.replace(/{title}/g, '2026년도 상반기 지침 안내')
  text = text.replace(/{receiptNo}/g, 'REC-0001')
  text = text.replace(/{mention}/g, '@홍길동')
  text = text.replace(/{assigneeName}/g, '홍길동')
  text = text.replace(/{senderOrg}/g, '보건복지부')
  text = text.replace(/{attachments}/g, '안내문.pdf, 서식.hwp')
  return text || '미리보기 텍스트가 없습니다.'
})

// ── 구글 챗 (채팅방 1곳 알림) ──
// 슬랙과 달리 구글 챗 엔드포인트는 CORS 를 허용하므로 응답을 읽어 성공·실패를 실제로 판별할 수 있다.
// (슬랙 테스트는 no-cors 라 "보냈다"까지만 알 수 있다 — 두 버튼의 문구가 다른 이유)
const saveGoogleChat = async () => {
  const orgRef = settingsDocRef(authStore.activeFacilityId, 'orgInfo')
  const snap = await getDoc(orgRef)
  const existing = snap.exists() ? snap.data() : {}
  await setDoc(orgRef, { ...existing, googleChatWebhookUrl: googleChatWebhookUrl.value.trim() })
  await settingsStore.loadFacilitySettings(authStore.activeFacilityId)
  await showAlert('저장 완료', '구글 챗 설정을 저장했습니다.', 'success')
}

const testGoogleChat = async () => {
  testingChat.value = true
  chatTestResult.value = null
  const res = await sendGoogleChatMessage(googleChatWebhookUrl.value.trim(), '🔔 공문서 관리 시스템 구글 챗 연동 테스트 메시지입니다.')
  chatTestResult.value = res.ok
    ? { ok: true, message: '✅ 전송 성공. 채팅방을 확인하세요.' }
    : { ok: false, message: `❌ 전송 실패 — ${res.error || '주소를 확인하세요.'}` }
  testingChat.value = false
}

const testSlack = async () => {
  testingSlack.value = true
  slackTestResult.value = null
  try {
    await fetch(slackWebhookUrl.value, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ text: '🔔 공문서 관리 시스템 Slack 연동 테스트 메시지입니다.' }),
      mode: 'no-cors'
    })
    slackTestResult.value = { ok: true, message: '✅ 테스트 메시지 전송됨. Slack 채널을 확인하세요.' }
  } catch (e) {
    slackTestResult.value = { ok: false, message: '❌ 전송 실패. URL을 확인하세요.' }
  } finally {
    testingSlack.value = false
  }
}

const syncSlackUsers = async () => {
  if (!slackBotToken.value.trim()) {
    await showAlert('토큰이 필요합니다', '슬랙 봇 토큰을 먼저 입력하세요.', 'error')
    return
  }
  isSyncing.value = true
  syncResult.value = null
  try {
    // 1. Slack 워크스페이스 사용자 목록 조회
    const slackUsers = await fetchSlackWorkspaceUsers(slackBotToken.value.trim())

    // 2. 앱 등록 사용자 목록 조회 (전체, 비활성 포함)
    const snap = await getDocs(query(collection(db, 'users'), where('facilityId', '==', authStore.activeFacilityId)))
    const appUsers = snap.docs.map(d => ({ id: d.id, ...d.data() }))

    // 3. 이메일 기준 매칭 → { email: slackMemberId }
    const memberMap = {}
    let matchCount = 0
    for (const appUser of appUsers) {
      if (!appUser.email) continue
      const slackUser = slackUsers.find(
        m => m.profile?.email?.toLowerCase() === appUser.email.toLowerCase()
      )
      if (slackUser) {
        memberMap[appUser.email] = slackUser.id
        matchCount++
      }
    }

    // 4. Firestore 저장
    const orgRef = settingsDocRef(authStore.activeFacilityId, 'orgInfo')
    const orgSnap = await getDoc(orgRef)
    const existing = orgSnap.exists() ? orgSnap.data() : {}
    await setDoc(orgRef, {
      ...existing,
      slackBotToken: slackBotToken.value.trim(),
      slackMemberMap: memberMap
    })
    await settingsStore.loadFacilitySettings(authStore.activeFacilityId)

    syncResult.value = {
      ok: true,
      message: `✅ ${appUsers.length}명 중 ${matchCount}명 매칭 완료 — 검토 알림 시 자동 멘션이 적용됩니다.`
    }
  } catch (e) {
    syncResult.value = { ok: false, message: `❌ 오류: ${e.message}` }
  } finally {
    isSyncing.value = false
  }
}

const saveDriveFolderId = async () => {
  const orgRef = settingsDocRef(authStore.activeFacilityId, 'orgInfo')
  const snap = await getDoc(orgRef)
  const existing = snap.exists() ? snap.data() : {}
  await setDoc(orgRef, {
    ...existing,
    driveFolderId: driveFolderId.value.trim()
  })
  await settingsStore.loadFacilitySettings(authStore.activeFacilityId)
  await showAlert('저장 완료', 'Drive 폴더 ID를 저장했습니다.', 'success')
}

// 비활성 분류 접기 — 이름을 바꾸거나 다시 활성화할 때만 펼친다
const showInactiveCategories = ref(false)
const inactiveCategoryCount = computed(() => categories.value.filter(c => !c.active).length)
const visibleCategories = computed(() => showInactiveCategories.value ? categories.value : categories.value.filter(c => c.active))

// 분류 삭제 — **문서가 한 건도 없는 분류만**.
// 문서가 있는 분류를 지우고 같은 이름으로 다시 만들면 코드가 새로 나와 그해 번호가 1부터 다시 시작 → 같은 번호 두 번.
// 확인은 저장 시점이 아니라 **누른 시점**에 문서(categoryCode: 내부문서 / category: 옛 수신 공문)·카운터(올해·작년)를 읽는다.
const deletingCategory = ref('')
const categoryInUse = async (code) => {
  const fid = authStore.activeFacilityId
  const docsCol = collection(db, 'documents')
  const [a, b] = await Promise.all([
    getDocs(query(docsCol, where('facilityId', '==', fid), where('categoryCode', '==', code), limit(1))),
    getDocs(query(docsCol, where('facilityId', '==', fid), where('category', '==', code), limit(1)))
  ])
  if (!a.empty || !b.empty) return '이 분류로 발급·분류된 문서가 있습니다'
  const year = new Date().getFullYear()
  for (const y of [year, year - 1]) {
    const c = await getDoc(doc(db, 'counters', `${fid}_${code}_${y}`))
    if (c.exists() && (c.data().seq || 0) > 0) return `${y}년에 이 분류로 번호가 발급된 기록이 있습니다`
  }
  return ''
}
const deleteCategory = async (cat) => {
  const key = cat.code || cat.name
  // 아직 저장 전(코드 없음)인 분류는 화면에서만 지우면 된다
  if (!cat.code) {
    categories.value = categories.value.filter(c => c !== cat)
    return
  }
  deletingCategory.value = key
  try {
    const reason = await categoryInUse(cat.code)
    if (reason) {
      await showAlert('삭제할 수 없음', `「${cat.name}」 — ${reason}.

지우면 같은 이름을 다시 만들 때 번호가 1번부터 다시 시작해 같은 번호가 두 번 생깁니다. 대신 「비활성」으로 두세요 (목록에서 접힙니다).`, 'warning')
      return
    }
    const ok = await showConfirm('분류 삭제', `「${cat.name}」 분류를 지웁니다. 아직 이 분류로 만든 문서가 없어 잃는 것은 없습니다.

지운 뒤에는 되돌릴 수 없습니다. 계속할까요?`, { type: 'warning', confirmText: '삭제' })
    if (!ok) return
    const remaining = categories.value.filter(c => c !== cat)
    await setDoc(settingsDocRef(authStore.activeFacilityId, 'categories'), { items: remaining })
    categories.value = remaining
    await showAlert('삭제 완료', `「${cat.name}」 분류를 지웠습니다.`, 'success')
  } catch (e) {
    await showAlert('삭제 실패', `확인 중 문제가 발생했습니다.${e?.code ? ` (${e.code})` : ''}`, 'error')
  } finally {
    deletingCategory.value = ''
  }
}

const addCategory = async () => {
  const name = await showPrompt('새 문서 분류', '분류 이름을 입력하세요. 문서번호에 그대로 찍힙니다.', { required: true, placeholder: '예: 서비스지원' })
  if(name) {
    // code는 저장 시점에 부여한다 (저장하지 않고 나간 코드가 다음 번호를 소모하지 않도록).
    categories.value.push({
      name,
      active: true
    })
  }
}

// 문서번호 채번 카운터 ID(counters/{시설}_{코드}_{연도})에 쓰이므로 ascii 소문자·숫자만 허용한다.
// 분류 이름(한글)을 쓰면 보안 규칙의 정규식이 이름에 따라 무너진다.
// 대문자를 허용하는 이유: 이 화면의 분류 추가가 예전부터 'CAT1234' 형태로 코드를 붙여 왔고,
// DocDetailModal 이 문서의 category 필드에 그 코드를 저장한다. 소문자로 다시 매기면
// 이미 분류된 운영 문서의 분류 연결이 끊긴다. 보안상으로는 동일하다 —
// [A-Za-z0-9]+ 에는 '_' 도 '.' 도 없어 카운터 ID 의 세그먼트를 삼키거나 정규식이 번질 수 없다.
// (소문자 제한은 원래 시설 ID 에 필요했던 것이고 코드 자리에는 필요 없다)
const CATEGORY_CODE_RE = /^[A-Za-z0-9]+$/

// 이미 부여된 코드는 절대 바꾸지 않는다 — 발행된 문서번호의 카운터가 그 코드에 묶여 있고,
// 기존 문서의 category 필드가 그 코드를 참조한다.
// 번호는 재사용하지 않는다(현재 코드 중 최대 번호 + 1). 재사용하면 옛 분류의 카운터를 물려받아
// 새 분류의 첫 문서가 1번이 아닌 번호로 시작한다.
const assignCategoryCodes = (items) => {
  let maxNum = 0
  items.forEach(c => {
    const m = /^c([0-9]+)$/.exec(c.code || '')
    if (m) maxNum = Math.max(maxNum, Number(m[1]))
  })
  return items.map(c => CATEGORY_CODE_RE.test(c.code || '') ? c : { ...c, code: 'c' + (++maxNum) })
}

// ── 보존기간 기본값 (v2.1.62) — 외부발송·수신. 분류 문서(categories)에 함께 두지 않는 이유: 분류 저장·삭제가
//    { items } 로 문서를 통째로 쓰므로(옛 화면 포함) 같은 문서의 다른 칸이 지워진다. 그래서 settings/retention 따로.
const retentionOutbound = ref('')
const retentionInbound = ref('')
const saveRetentionDefaults = async () => {
  try {
    await setDoc(settingsDocRef(authStore.activeFacilityId, 'retention'), {
      outbound: isRetentionCode(retentionOutbound.value) ? retentionOutbound.value : '',
      inbound: isRetentionCode(retentionInbound.value) ? retentionInbound.value : ''
    })
    await showAlert('저장 완료', '보존기간 기본값을 저장했습니다. 앞으로 기안·접수하는 문서에 미리 채워집니다.', 'success')
  } catch (e) {
    await showAlert('저장 실패', `보존기간 기본값을 저장하지 못했습니다.${e?.code ? ` (${e.code})` : ''}`, 'error')
  }
}

const saveCategories = async () => {
  // 보존기간 기본값(retention)은 목록의 칸으로 함께 저장된다 — 고르지 않은 분류는 칸을 빼서 저장한다
  const items = categories.value.map(c => {
    const { retention, ...rest } = c
    return { ...rest, name: (c.name || '').trim(), ...(isRetentionCode(retention) ? { retention } : {}) }
  })
  if (items.some(c => !c.name)) {
    await showAlert('저장할 수 없음', '이름이 비어 있는 분류가 있습니다. 분류 이름은 문서번호에 그대로 찍히므로 반드시 입력해야 합니다.', 'error')
    return
  }
  const names = items.map(c => c.name)
  const dup = names.find((n, i) => names.indexOf(n) !== i)
  if (dup) {
    await showAlert('저장할 수 없음', `분류 이름이 중복됩니다: "${dup}"\n분류마다 문서번호가 따로 매겨지므로 이름이 같으면 문서를 구분할 수 없습니다.`, 'error')
    return
  }
  const withCodes = assignCategoryCodes(items)
  await setDoc(settingsDocRef(authStore.activeFacilityId, 'categories'), { items: withCodes })
  categories.value = withCodes
  await showAlert('저장 완료', '분류를 저장했습니다.', 'success')
}

// 단계 추가·삭제. level 은 저장 시점에 1..n 으로 다시 매기므로 여기서는 화면 순서만 다룬다.
const addReviewStep = () => {
  reviewSteps.value.push({ level: reviewSteps.value.length + 1, label: '', email: '', name: '' })
}

const removeReviewStep = async (idx) => {
  // 단계가 하나도 없으면 접수한 문서를 아무도 검토할 수 없다 — 마지막 하나는 남긴다.
  if (reviewSteps.value.length <= 1) {
    await showAlert('단계를 뺄 수 없음', '결재 단계는 최소 1개가 필요합니다.\n단계를 모두 없애면 접수한 문서를 아무도 검토할 수 없습니다.', 'error')
    return
  }
  const step = reviewSteps.value[idx]
  const who = [step.label, step.name].filter(Boolean).join(' · ') || `${idx + 1}단계`
  if (!await showConfirm('단계 빼기', `'${who}' 단계를 결재선에서 뺍니다.\n\n이미 접수된 문서는 그대로입니다 — 접수 시점의 결재선을 문서가 따로 갖고 있습니다.\n앞으로 접수하는 문서부터 바뀝니다.`)) return
  reviewSteps.value.splice(idx, 1)
}

const saveReviewSteps = async () => {
  // 검토자가 비어 있는 단계는 아무도 승인할 수 없어 문서가 그 단계에서 영원히 멈춘다.
  // 예전에는 단계가 3개로 고정이라 '쓰지 않는 단계'를 비워 두는 것 말고는 방법이 없었지만,
  // 이제 단계를 뺄 수 있으므로 비워 두는 대신 빼야 한다.
  const empty = reviewSteps.value.findIndex(s => !(s.email || '').trim())
  if (empty !== -1) {
    await showAlert('저장할 수 없음', `${empty + 1}단계에 검토자가 지정되지 않았습니다.

비워 두면 그 단계에서 문서가 멈춥니다. 쓰지 않는 단계라면 '빼기'로 삭제하세요.`, 'error')
    return
  }
  const noLabel = reviewSteps.value.findIndex(s => !(s.label || '').trim())
  if (noLabel !== -1) {
    await showAlert('저장할 수 없음', `${noLabel + 1}단계의 직책 이름이 비어 있습니다.

이 이름은 문서·대장·인쇄의 결재란에 그대로 표시됩니다.`, 'error')
    return
  }
  // level 을 화면 순서대로 다시 매긴다. 단계를 중간에서 빼면 level 이 어긋나기 때문이다.
  const cleaned = reviewSteps.value.map((s, i) => ({ ...s, level: i + 1, label: s.label.trim() }))
  // ⚠️ merge:true — 같은 문서의 flows(내부문서 결재선 세트)를 지우지 않기 위함.
  // 세트를 저장한 뒤 이 버튼을 누르는 순서에서 조용히 데이터가 날아가던 경로였다.
  await setDoc(settingsDocRef(authStore.activeFacilityId, 'reviewFlow'), { steps: cleaned }, { merge: true })
  reviewSteps.value = cleaned
  await showAlert('저장 완료', '흐름을 저장했습니다.', 'success')
}

onMounted(() => {
  loadSettings()
  loadRegisteredUsers()
  loadDriveOauthClientId()   // G4 시험 — 저장된 OAuth 클라이언트 ID
  loadIndexReady()           // R089 — 결재 색인 사용 여부 표시
})
</script>
