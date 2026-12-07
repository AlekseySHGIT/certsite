<template>
  <div class="news-page">
    <div class="news-list">
      <v-card
        v-for="(item, index) in visibleNews"
        :key="index"
        class="news-card"
        variant="flat"
        rounded="xl"
      >
        <div class="news-image">
          <v-img :src="item.image" :alt="item.title" cover height="100%" min-height="160" :eager="true"></v-img>
        </div>
        <div class="news-content">
          <div class="news-date">
            <v-icon size="16" class="me-1">mdi-calendar-blank-outline</v-icon>{{ item.date }}
          </div>
          <h2 class="news-title">{{ item.title }}</h2>
          <p class="news-excerpt">{{ item.excerpt }}</p>
        </div>
      </v-card>

      <div v-if="news.length > pageSize" class="text-center mt-2">
        <v-btn
          color="primary"
          variant="tonal"
          :prepend-icon="showAll ? 'mdi-chevron-up' : 'mdi-chevron-down'"
          @click="showAll = !showAll"
        >
          {{ showAll ? 'Свернуть' : `Все новости (${news.length})` }}
        </v-btn>
      </div>
    </div>
  </div>
</template>

<script setup>
import { ref, computed } from 'vue'

const pageSize = 3
const showAll = ref(false)

const news = ref([
  {
    date: '18 февраля 2022',
    title: 'How To',
    excerpt: 'Знаем Вы не цепи в заявке Добавить в панели расчет, учесть домены - цены не привязаны...',
    image: '/news1.jpg'
  },
  {
    date: '05 июня 2019',
    title: 'Бензин перестал приносить прибыль в России',
    excerpt: 'Прибыльность от продажи бензина на автозаправочных станциях (АЗС) снизилась в десять раз...',
    image: '/news2.jpg'
  },
  {
    date: '05 июня 2019',
    title: 'Пункты ПДД, которые водитель должен знать наизусть',
    excerpt: 'Правила дорожного движения предназначены для того, чтобы на наших дорогах не было каких и...',
    image: '/news3.jpg'
  },
  {
    date: '05 июня 2019',
    title: 'ТОП-5 автомобилей с самыми надежными кондиционерами',
    excerpt: 'Сейчас современный транспорт трудно представить без кондиционера. Особенно он актуальный...',
    image: '/news4.jpg'
  }
])

const visibleNews = computed(() => (showAll.value ? news.value : news.value.slice(0, pageSize)))
</script>

<style scoped>
.news-page {
  max-width: 1100px;
  margin: 0 auto;
}

.news-list {
  display: flex;
  flex-direction: column;
  gap: 16px;
}

.news-card {
  display: flex;
  overflow: hidden;
  border: 1px solid rgb(var(--v-theme-outline-variant));
  background: rgb(var(--v-theme-surface));
  transition: box-shadow .2s ease;
}

.news-card:hover {
  box-shadow: var(--md-elev-1);
}

.news-image {
  width: 240px;
  flex-shrink: 0;
  background: rgb(var(--v-theme-surface-container));
}

.news-content {
  padding: 20px 24px;
  flex: 1 1 auto;
  min-width: 0;
}

.news-date {
  display: flex;
  align-items: center;
  color: rgb(var(--v-theme-on-surface-variant));
  font-size: 13px;
  margin-bottom: 8px;
}

.news-title {
  font-size: 20px;
  font-weight: 500;
  line-height: 1.3;
  margin: 0 0 8px;
  color: rgb(var(--v-theme-on-surface));
  overflow-wrap: anywhere;
}

.news-excerpt {
  color: rgb(var(--v-theme-on-surface-variant));
  font-size: 15px;
  margin: 0;
  line-height: 1.5;
  overflow-wrap: anywhere;
}

@media (max-width: 700px) {
  .news-card {
    flex-direction: column;
  }

  .news-image {
    width: 100%;
    height: 180px;
  }
}
</style>
