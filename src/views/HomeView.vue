<template>
  <v-container fluid class="pa-0">
    <!-- Hero -->
    <v-card class="hero-card mb-6" rounded="xl" elevation="0">
      <div class="hero-content pa-8 pa-md-12">
        <div class="hero-badge mb-4">Центр сертификации</div>
        <h1 class="hero-title mb-3">
          Сертификация продукции<br />быстро и прозрачно
        </h1>
        <p class="hero-subtitle mb-6">
          Полный спектр услуг по сертификации продукции и оформлению документов.
          Создавайте заявки, отслеживайте статусы и получайте документы онлайн.
        </p>
        <div class="d-flex ga-3 flex-wrap">
          <Can I="create" a="Application">
            <v-btn
              color="white"
              size="large"
              rounded="lg"
              prepend-icon="mdi-plus-circle"
              to="/application/create"
              class="hero-btn text-primary font-weight-bold"
            >
              Создать заявку
            </v-btn>
          </Can>
          <v-btn
            variant="outlined"
            color="white"
            size="large"
            rounded="lg"
            to="/news"
            class="hero-btn-outline"
          >
            Новости и изменения
          </v-btn>
        </div>
      </div>
    </v-card>

    <!-- Feature cards -->
    <v-row>
      <!-- Applications Card -->
      <Can I="read" a="Application">
        <v-col cols="12" md="4">
          <v-card class="feature-card d-flex flex-column" rounded="xl" elevation="0" border>
            <v-card-item>
              <template v-slot:prepend>
                <v-avatar color="primary" rounded="lg" size="44" variant="tonal">
                  <v-icon color="primary">mdi-file-document-multiple</v-icon>
                </v-avatar>
              </template>
              <v-card-title class="font-weight-medium">Заявки</v-card-title>
            </v-card-item>
            <v-card-text class="text-medium-emphasis">
              Создавайте и управляйте заявками на сертификацию продукции.
              Отслеживайте статус обработки и получайте уведомления.
            </v-card-text>
            <v-card-actions class="mt-auto pa-4">
              <Can I="read" a="Application" passThrough v-slot="{ allowed }">
                <v-btn color="primary" variant="flat" rounded="lg" to="/applications" :disabled="!allowed">
                  Перейти к заявкам
                </v-btn>
              </Can>
            </v-card-actions>
          </v-card>
        </v-col>
      </Can>

      <!-- News Card -->
      <Can I="read" a="News">
        <v-col cols="12" md="4">
          <v-card class="feature-card d-flex flex-column" rounded="xl" elevation="0" border>
            <v-card-item>
              <template v-slot:prepend>
                <v-avatar color="info" rounded="lg" size="44" variant="tonal">
                  <v-icon color="info">mdi-newspaper</v-icon>
                </v-avatar>
              </template>
              <v-card-title class="font-weight-medium">Новости</v-card-title>
            </v-card-item>
            <v-card-text class="text-medium-emphasis">
              Будьте в курсе последних изменений в законодательстве,
              новых требований к сертификации и важных событий.
            </v-card-text>
            <v-card-actions class="mt-auto pa-4">
              <v-btn color="info" variant="flat" rounded="lg" to="/news">
                Читать новости
              </v-btn>
            </v-card-actions>
          </v-card>
        </v-col>
      </Can>

      <!-- Profile Card -->
      <Can I="read" a="Profile">
        <v-col cols="12" md="4">
          <v-card class="feature-card d-flex flex-column" rounded="xl" elevation="0" border>
            <v-card-item>
              <template v-slot:prepend>
                <v-avatar color="success" rounded="lg" size="44" variant="tonal">
                  <v-icon color="success">mdi-account</v-icon>
                </v-avatar>
              </template>
              <v-card-title class="font-weight-medium">Личный кабинет</v-card-title>
            </v-card-item>
            <v-card-text class="text-medium-emphasis">
              Управляйте своим профилем, просматривайте историю заявок
              и документов, обновляйте контактную информацию.
            </v-card-text>
            <v-card-actions class="mt-auto pa-4">
              <v-btn color="success" variant="flat" rounded="lg" to="/profile">
                Перейти в личный кабинет
              </v-btn>
            </v-card-actions>
          </v-card>
        </v-col>
      </Can>

      <!-- Admin Dashboard -->
      <Can I="manage" a="all">
        <v-col cols="12" md="4">
          <v-card class="feature-card admin-card d-flex flex-column" rounded="xl" elevation="0" border>
            <v-card-item>
              <template v-slot:prepend>
                <v-avatar color="primary" rounded="lg" size="44" variant="tonal">
                  <v-icon color="primary">mdi-view-dashboard</v-icon>
                </v-avatar>
              </template>
              <v-card-title class="font-weight-medium">Панель администратора</v-card-title>
            </v-card-item>
            <v-card-text class="text-medium-emphasis">
              Доступ к административным функциям системы, управление
              пользователями, настройка параметров доступа.
            </v-card-text>
            <v-card-actions class="mt-auto pa-4">
              <v-btn color="primary" variant="flat" rounded="lg" to="/settings">
                Перейти в панель администратора
              </v-btn>
            </v-card-actions>
          </v-card>
        </v-col>
      </Can>
    </v-row>
  </v-container>
</template>

<script setup>
</script>

<style scoped>
.hero-card {
  background: linear-gradient(135deg, #0B57D0 0%, #1A73E8 60%, #4C8DF6 100%);
  position: relative;
  overflow: hidden;
}

.hero-card::after {
  content: '';
  position: absolute;
  top: -80px;
  right: -80px;
  width: 320px;
  height: 320px;
  border-radius: 50%;
  background: rgba(255, 255, 255, 0.08);
}

.hero-card::before {
  content: '';
  position: absolute;
  bottom: -120px;
  right: 180px;
  width: 240px;
  height: 240px;
  border-radius: 50%;
  background: rgba(255, 255, 255, 0.06);
}

.hero-content {
  position: relative;
  z-index: 1;
}

.hero-badge {
  display: inline-block;
  padding: 6px 14px;
  border-radius: 999px;
  background: rgba(255, 255, 255, 0.15);
  backdrop-filter: blur(4px);
  color: #fff;
  font-size: 13px;
  font-weight: 500;
  letter-spacing: 0.2px;
}

.hero-title {
  color: #fff;
  font-size: clamp(28px, 4vw, 42px);
  font-weight: 400;
  line-height: 1.15;
  letter-spacing: 0;
}

.hero-subtitle {
  color: rgba(255, 255, 255, 0.85);
  font-size: 16px;
  max-width: 560px;
  line-height: 1.6;
}

.hero-btn {
  box-shadow: var(--md-elev-1);
}

.hero-btn-outline {
  border-color: rgba(255, 255, 255, 0.45) !important;
}

.feature-card {
  height: 100%;
  background: rgb(var(--v-theme-surface));
  border-color: rgb(var(--v-theme-outline-variant)) !important;
  transition: box-shadow 0.2s ease, background-color 0.2s ease;
}

.feature-card:hover {
  box-shadow: var(--md-elev-1) !important;
}

.admin-card {
  background: rgb(var(--v-theme-primary-container));
  border-color: transparent !important;
}
</style>
