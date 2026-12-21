<!-- 개인정보처리방침 — 로그인 없이 열리는 공개 페이지.
     OAuth 동의 화면(외부·프로덕션)이 이 주소를 필수로 요구한다: /privacy
     ⚠️ 배포 전에 [대괄호] 자리를 기관 정보로 바꾸고, 내용이 기관의 실제 운영과 맞는지 확인한다.
     내용은 이 앱이 **실제로** 하는 일만 적는다 (사실과 다른 방침은 방침이 아니다). -->
<template>
  <div class="min-h-screen bg-gray-50 py-10 px-5">
    <div class="max-w-3xl mx-auto bg-white rounded-2xl shadow-sm border border-gray-100 p-8">
      <h1 class="text-xl font-bold text-gray-900">개인정보처리방침</h1>
      <p class="text-sm text-gray-500 mt-1">통합포털 (공문서 관리 시스템)</p>
      <p class="text-xs text-gray-400 mt-1">시행일: [시행일을 적어 주세요]</p>

      <div class="mt-8 space-y-7 text-sm leading-relaxed text-gray-700">
        <section>
          <h2 class="font-bold text-gray-900 mb-2">1. 이 시스템은 무엇인가</h2>
          <p>통합포털은 [기관 이름]이 이용하는, <strong>공문서를 접수·기안·결재·발송</strong>하기 위해 쓰는 내부 업무 시스템입니다. 일반에 공개된 서비스가 아니며, 각 시설 관리자가 등록·승인한 직원만 이용합니다.</p>
          <p class="mt-2 text-gray-500">시설마다 별개의 구글 도메인을 쓰는 경우가 있어, 각 시설은 자기 시설의 계정·드라이브로 이 시스템을 이용합니다.</p>
        </section>

        <section>
          <h2 class="font-bold text-gray-900 mb-2">2. 처리하는 개인정보</h2>
          <ul class="list-disc list-inside space-y-1">
            <li><strong>직원 계정 정보</strong>: 이름, 업무용 이메일, 소속 시설·부서, 권한, 서명·도장 이미지(등록한 경우)</li>
            <li><strong>업무 기록</strong>: 문서의 기안·검토·결재·접수·발송 이력과 그 일시, 처리한 사람</li>
            <li><strong>문서 내용과 첨부파일</strong>: 직원이 작성하거나 접수한 공문서. 업무 성격상 이용자(어르신 등)의 이름 등 개인정보가 문서 안에 포함될 수 있습니다.</li>
          </ul>
          <p class="mt-2">이용자 개인정보는 직원이 작성·접수한 문서에 담겨 처리되며, 시스템이 별도로 수집하지 않습니다.</p>
        </section>

        <section>
          <h2 class="font-bold text-gray-900 mb-2">3. 처리 목적</h2>
          <p>공문서의 접수·분류·담당자 배정, 기안과 결재 진행, 외부기관 발송과 그 기록 보존, 문서 대장 작성·조회, 담당자 알림 발송. 이 목적 외로는 이용하지 않습니다.</p>
        </section>

        <section>
          <h2 class="font-bold text-gray-900 mb-2">4. 보관과 파기</h2>
          <p>공문서와 그 처리 이력은 <strong>공공기록물·법인 문서 보존 규정에 따른 기간</strong> 동안 보관합니다. 결재가 끝난 문서는 기록의 증거력을 위해 수정·삭제할 수 없습니다. 직원 계정 정보는 퇴사 등으로 이용이 끝나면 시설 관리자가 비활성 처리하며, 보존 의무가 없는 정보는 지체 없이 파기합니다.</p>
        </section>

        <section>
          <h2 class="font-bold text-gray-900 mb-2">5. 처리 위탁 (외부 서비스)</h2>
          <ul class="list-disc list-inside space-y-1">
            <li><strong>Google (Firebase)</strong> — 로그인 인증, 데이터베이스, 웹 호스팅</li>
            <li><strong>Google Drive</strong> — 첨부파일 보관. 파일은 <strong>각 시설의 구글 드라이브</strong>에 저장되며, 이 시스템은 그 시설이 승인한 범위(이 앱이 만든 파일)에서만 접근합니다.</li>
            <li><strong>Slack · Google Chat</strong> — 담당자 업무 알림 (문서 제목·번호·담당자명 등 알림에 필요한 최소 정보)</li>
          </ul>
        </section>

        <section>
          <h2 class="font-bold text-gray-900 mb-2">6. 시설 간 정보 분리</h2>
          <p>시설마다 데이터가 분리되어 있어, 한 시설의 직원은 <strong>다른 시설의 문서를 볼 수 없습니다</strong>. 이 제한은 화면이 아니라 서버의 보안 규칙으로 강제됩니다. 시설 간에 공문을 주고받는 경우에만, 보낸 쪽이 발송한 그 문서에 한해 받는 시설에 전달됩니다.</p>
        </section>

        <section>
          <h2 class="font-bold text-gray-900 mb-2">7. 이용자의 권리</h2>
          <p>직원은 자신의 계정 정보에 대해 열람·정정·삭제·처리정지를 요구할 수 있습니다. 문서에 포함된 이용자 개인정보에 관한 요구는 해당 시설의 개인정보 보호책임자에게 하실 수 있습니다. 다만 법령에 따라 보존해야 하는 기록은 삭제가 제한될 수 있습니다.</p>
        </section>

        <section>
          <h2 class="font-bold text-gray-900 mb-2">8. 안전조치</h2>
          <p>접근 권한을 역할별로 나누어 부여하고, 시설 간 데이터 분리와 결재 권한을 서버에서 검사합니다. 전송 구간은 암호화(HTTPS)하며, 미승인 계정은 어떤 문서도 열 수 없습니다.</p>
        </section>

        <section>
          <h2 class="font-bold text-gray-900 mb-2">9. 문의</h2>
          <p>개인정보 처리에 관한 문의: [담당자 이메일]</p>
          <p class="text-gray-500 mt-1">[기관 이름] · [주소] · [전화번호]</p>
        </section>

        <section class="pt-2 border-t border-gray-100">
          <p class="text-xs text-gray-400">이 방침이 변경되면 이 페이지에 시행일과 함께 공개합니다.</p>
        </section>
      </div>

      <div class="mt-8">
        <a href="/" class="text-sm text-blue-600 underline">← 통합포털로 돌아가기</a>
      </div>
    </div>
  </div>
</template>
