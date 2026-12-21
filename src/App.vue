<template>
  <router-view />
  <!-- 앱 공용 다이얼로그 — 여기 한 번만 둔다. 모든 화면(로그인·설치 마법사 포함)이 이것을 쓴다. -->
  <AppDialog />
</template>
<script setup>
import AppDialog from './components/AppDialog.vue'
</script>
