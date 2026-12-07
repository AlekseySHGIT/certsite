<template>
  <div class="docs-page">
    <!-- Header -->
    <section class="docs-hero mb-6">
      <div class="docs-hero__icon">
        <v-icon size="32">mdi-book-open-page-variant</v-icon>
      </div>
      <div class="docs-hero__text">
        <h1 class="text-h4 font-weight-medium mb-1">Документация</h1>
        <p class="text-body-1 text-medium-emphasis mb-0">
          Руководство пользователя Центра сертификации: заявки, роли, статусы и документы.
        </p>
      </div>
      <v-text-field
        v-model="query"
        class="docs-hero__search"
        placeholder="Поиск по документации"
        prepend-inner-icon="mdi-magnify"
        variant="solo-filled"
        flat
        rounded="pill"
        hide-details
        clearable
      />
    </section>

    <v-row>
      <!-- Table of contents -->
      <v-col cols="12" md="3" class="d-none d-md-block">
        <v-card class="docs-toc" variant="flat" rounded="xl">
          <div class="text-overline px-4 pt-3">Содержание</div>
          <v-list density="compact" nav bg-color="transparent">
            <v-list-item
              v-for="s in filteredSections"
              :key="s.id"
              :prepend-icon="s.icon"
              :title="s.title"
              :active="activeId === s.id"
              color="primary"
              rounded="pill"
              @click="scrollTo(s.id)"
            />
          </v-list>
        </v-card>
      </v-col>

      <!-- Content -->
      <v-col cols="12" md="9">
        <v-chip-group v-model="mobileSection" class="d-md-none mb-4" mandatory selected-class="text-primary">
          <v-chip
            v-for="s in filteredSections"
            :key="s.id"
            :value="s.id"
            :prepend-icon="s.icon"
            variant="tonal"
            @click="scrollTo(s.id)"
          >{{ s.title }}</v-chip>
        </v-chip-group>

        <v-alert
          v-if="!filteredSections.length"
          type="info"
          variant="tonal"
          rounded="xl"
          class="mb-4"
        >
          По запросу «{{ query }}» ничего не найдено.
        </v-alert>

        <v-card
          v-for="s in filteredSections"
          :id="`doc-${s.id}`"
          :key="s.id"
          class="docs-section mb-5"
          variant="flat"
          rounded="xl"
        >
          <v-card-item class="pb-0">
            <template #prepend>
              <v-avatar color="primary" variant="tonal" rounded="lg" size="44">
                <v-icon>{{ s.icon }}</v-icon>
              </v-avatar>
            </template>
            <v-card-title class="text-h6 font-weight-medium text-wrap">{{ s.title }}</v-card-title>
            <v-card-subtitle class="text-wrap">{{ s.subtitle }}</v-card-subtitle>
          </v-card-item>

          <v-card-text class="docs-body">
            <!-- Getting started -->
            <template v-if="s.id === 'start'">
              <p>
                Сервис позволяет подавать заявки на сертификацию и декларирование продукции,
                отслеживать их статус и получать документы онлайн.
              </p>
              <ol class="docs-steps">
                <li><b>Регистрация.</b> Нажмите «Регистрация» в правом верхнем углу и заполните данные компании (ИНН, ОГРН, адреса, контакты).</li>
                <li><b>Вход.</b> Нажмите «Войти», укажите email и пароль.</li>
                <li><b>Создание заявки.</b> В меню слева выберите «Создать заявку», укажите тип заявки и заполните форму.</li>
                <li><b>Отслеживание.</b> Все заявки доступны в разделе «Заявки» — там же видны статус, менеджер и эксперт.</li>
                <li><b>Документы.</b> Счета и сертификаты формируются из карточки заявки.</li>
              </ol>
              <div class="d-flex flex-wrap ga-2 mt-4">
                <v-btn v-if="!authStore.isAuthenticated" color="primary" variant="flat" prepend-icon="mdi-login" to="/login">Войти</v-btn>
                <v-btn v-if="!authStore.isAuthenticated" variant="tonal" prepend-icon="mdi-account-plus" to="/register">Регистрация</v-btn>
                <v-btn v-if="authStore.isAuthenticated" color="primary" variant="flat" prepend-icon="mdi-file-document-multiple" to="/applications">Перейти к заявкам</v-btn>
              </div>
            </template>

            <!-- Roles -->
            <template v-else-if="s.id === 'roles'">
              <p>Доступ к разделам и действиям зависит от роли пользователя. В системе 100 демо-учётных записей: 60 клиентов, 20 экспертов, 12 менеджеров и 8 администраторов (пароль совпадает с email, быстрый вход — на странице входа).</p>
              <div class="docs-table-wrap">
                <v-table density="comfortable" class="docs-table">
                  <thead>
                    <tr>
                      <th>Роль</th>
                      <th>Возможности</th>
                    </tr>
                  </thead>
                  <tbody>
                    <tr v-for="r in roles" :key="r.name">
                      <td class="text-no-wrap">
                        <v-chip :color="r.color" size="small" variant="tonal" :prepend-icon="r.icon">{{ r.name }}</v-chip>
                      </td>
                      <td>{{ r.can }}</td>
                    </tr>
                  </tbody>
                </v-table>
              </div>
            </template>

            <!-- Create application -->
            <template v-else-if="s.id === 'create'">
              <p>Откройте «Создать заявку» в меню. Вверху формы выберите вкладку с типом заявки:</p>
              <div class="docs-types">
                <div v-for="t in types" :key="t.title" class="docs-type">
                  <v-icon color="primary" class="mb-2">{{ t.icon }}</v-icon>
                  <div class="text-subtitle-2 font-weight-medium">{{ t.title }}</div>
                  <div class="text-body-2 text-medium-emphasis">{{ t.text }}</div>
                </div>
              </div>
              <h3 class="docs-h3">Заполнение формы</h3>
              <ul>
                <li><b>Заявитель</b> — наименование, ИНН, ОГРН, юридический и фактический адреса, контакты.</li>
                <li><b>Продукция</b> — технический регламент (ТР ТС), описание, код ТН ВЭД, стандарты.</li>
                <li><b>Изготовитель</b> — если совпадает с заявителем, выберите «Да», и поля заполнятся автоматически.</li>
                <li><b>Испытания</b> — наличие собственного протокола, лаборатория, количество протоколов.</li>
                <li><b>Файлы</b> — прикрепите выписку из ЕГРЮЛ и другие документы (значок скрепки).</li>
              </ul>
              <v-alert type="info" variant="tonal" rounded="lg" density="compact" class="mt-3">
                Нажмите «Сохранить» внизу формы. Заявка появится в списке со статусом «Черновик».
              </v-alert>
            </template>

            <!-- List -->
            <template v-else-if="s.id === 'list'">
              <p>Раздел «Заявки» показывает все доступные вам заявки в виде карточек.</p>
              <div class="docs-table-wrap">
                <v-table density="comfortable" class="docs-table">
                  <tbody>
                    <tr v-for="a in listActions" :key="a.name">
                      <td class="text-no-wrap"><v-icon size="small" class="me-2" color="primary">{{ a.icon }}</v-icon><b>{{ a.name }}</b></td>
                      <td>{{ a.text }}</td>
                    </tr>
                  </tbody>
                </v-table>
              </div>
            </template>

            <!-- Statuses -->
            <template v-else-if="s.id === 'statuses'">
              <p>Цветная полоса слева на карточке заявки соответствует её статусу.</p>
              <div class="docs-statuses">
                <div v-for="st in statuses" :key="st.name" class="docs-status">
                  <v-chip :color="st.color" size="small" variant="tonal" class="mb-1">{{ st.name }}</v-chip>
                  <div class="text-body-2 text-medium-emphasis">{{ st.text }}</div>
                </div>
              </div>
            </template>

            <!-- Documents -->
            <template v-else-if="s.id === 'documents'">
              <ul>
                <li><b>Счёт</b> — кнопка «Счёт» в карточке заявки формирует счёт на оплату в формате DOCX.</li>
                <li><b>Прикрепить счёт</b> — загрузите оплаченный счёт (PDF или DOCX) к заявке.</li>
                <li><b>Экспорт</b> — отметьте заявки флажками и нажмите «Экспорт выбранных», чтобы скачать декларации.</li>
                <li><b>Выпустить сертификат</b> — доступно после утверждения заявки; номер сертификата появляется в карточке, заявка получает статус «Выполнена».</li>
                <li><b>Документы профиля</b> — счета и акты доступны в «Профиле» на вкладке «Документы».</li>
              </ul>
            </template>

            <!-- Account -->
            <template v-else-if="s.id === 'account'">
              <ul>
                <li><b>Личный кабинет</b> — сводка по вашей учётной записи и последние заявки.</li>
                <li><b>Профиль</b> — редактирование реквизитов компании и контактов, история заявок и документы.</li>
                <li><b>Выход</b> — кнопка «Выйти» в верхней панели или в меню пользователя внизу боковой панели.</li>
              </ul>
            </template>

            <!-- Admin -->
            <template v-else-if="s.id === 'admin'">
              <p>
                Раздел «Настройки» доступен только администратору. В таблице прав отметьте, к каким страницам
                имеет доступ каждая роль, и нажмите «Сохранить изменения».
              </p>
              <p class="mb-0">
                Администратор также назначает экспертов на заявки (кнопка «Назначить эксперта» в карточке) и
                управляет пользователями в «Профиле» на вкладке «Пользователи».
              </p>
            </template>

            <!-- View as -->
            <template v-else-if="s.id === 'viewas'">
              <p>
                Администратор нажимает <b>«Смотреть как…»</b> в верхней панели, выбирает роль (клиент, эксперт, менеджер,
                администратор) и конкретного пользователя. Меню, список заявок и доступные кнопки становятся такими же, как у него.
              </p>
              <ul>
                <li>Сверху появляется синяя плашка с именем пользователя и кнопкой <b>«Вернуться»</b>.</li>
                <li>Действия в этом режиме записываются в журнал с пометкой «через Администратор».</li>
                <li>В режиме Backend сервер выдаёт отдельный JWT на 30 минут с полем <code>act</code> (RFC 8693); из этого режима нельзя переключиться повторно или открыть журнал.</li>
              </ul>
            </template>

            <!-- Journal -->
            <template v-else-if="s.id === 'journal'">
              <p>Пункт меню <b>«Запросы»</b> (администратор и менеджер) показывает все действия в системе:</p>
              <ul>
                <li>входы, выходы и неудачные попытки входа;</li>
                <li>создание, изменение и отправку заявок;</li>
                <li>взятие в работу и назначение экспертов;</li>
                <li>утверждение, отклонение (с причиной) и выпуск сертификатов;</li>
                <li>системные события Temporal: выставление счёта, регистрацию в FSA, напоминания.</li>
              </ul>
              <p class="mb-0">Есть поиск и фильтры по типу действия, результату (успешно / отказано) и источнику (пользователь, эмуляция, Temporal). Отказы бизнес-правил тоже попадают в журнал.</p>
            </template>

            <!-- Simulation -->
            <template v-else-if="s.id === 'simulation'">
              <p>
                Кнопка <b>«Эмуляция»</b> на странице заявок запускает сценарий, в котором до 100 пользователей работают одновременно
                (при 100 участниках — 60 клиентов, 20 экспертов и 12 менеджеров; администраторы не участвуют).
              </p>
              <ol class="docs-steps">
                <li>Клиенты входят в систему и создают заявки (часть остаётся черновиками).</li>
                <li>Эксперты берут заявки в работу, менеджеры назначают экспертов на остальные.</li>
                <li>Часть заявок эксперт отклоняет, клиент исправляет замечания и отправляет повторно.</li>
                <li>Менеджер отправляет заявку в FSA, эксперт утверждает, менеджер выпускает сертификат.</li>
              </ol>
              <p class="mb-0">
                Ход эмуляции виден в панели справа внизу, статусы заявок меняются в списке, все шаги пишутся в журнал запросов.
                В режиме Backend эмуляция выполняется как процесс Temporal, и каждый шаг — настоящий запрос к API под JWT этого пользователя.
              </p>
            </template>

            <!-- Backend -->
            <template v-else-if="s.id === 'backend'">
              <p>Переключатель <b>«Демо / Backend»</b> в верхней панели выбирает источник данных.</p>
              <div class="docs-table-wrap mb-3">
                <v-table density="comfortable" class="docs-table">
                  <tbody>
                    <tr><td class="text-no-wrap"><b>Демо</b></td><td>Всё работает в браузере, данные сохраняются локально. Подходит для показа на Vercel без сервера.</td></tr>
                    <tr><td class="text-no-wrap"><b>Backend</b></td><td>REST API на Node.js; каждое изменение заявки выполняется процессом Temporal; данные хранятся в PostgreSQL.</td></tr>
                  </tbody>
                </v-table>
              </div>
              <h3 class="docs-h3">Как устроено</h3>
              <ul>
                <li><b>Temporal Server 1.32</b> ведёт одну заявку как один процесс (<code>applicationWorkflow</code>): проверяет правила, меняет статус, пишет историю, вызывает FSA с автоматическими повторами и напоминает, если заявку никто не взял.</li>
                <li><b>PostgreSQL 18</b> хранит базы Temporal и базу приложения: пользователей, копию заявок для быстрых списков и журнал запросов.</li>
                <li><b>Всё через Temporal:</b> у API в базе есть только права на чтение заявок, пользователей и истории, поэтому изменить их в обход процессов Temporal невозможно. Пользователи тоже создаются процессом <code>registerUserWorkflow</code>. Проверка: <code>docker compose exec worker node dist/verify.js</code>.</li>
                <li><b>Ссылки на Temporal:</b> администратор в «Истории» заявки видит у каждой операции кнопку «Temporal», которая открывает это событие в Temporal UI. В журнале «Запросы» такая же кнопка есть у каждой операции с заявкой.</li>
                <li><b>Безопасность:</b> пароли хранятся в виде хэшей argon2id. Access-токен JWT живёт 15 минут, refresh-токен обновляется при каждом использовании, а повторное использование старого токена завершает все сессии этой цепочки. Также настроены проверка ролей на сервере, CORS-список доменов и ограничение частоты запросов на вход.</li>
              </ul>
              <h3 class="docs-h3">Запуск</h3>
              <pre class="docs-code">cp .env.example .env
docker compose up -d --build</pre>
              <p class="mb-0">
                Сайт — <code>http://localhost:3000</code>, API — <code>http://localhost:8081/api</code>, Temporal UI — <code>http://localhost:8088</code>.
                Для сайта на Vercel укажите в переключателе адрес вашего API и добавьте домен Vercel в <code>CORS_ORIGINS</code>.
              </p>
            </template>

            <!-- FAQ -->
            <template v-else-if="s.id === 'faq'">
              <v-expansion-panels variant="accordion" class="docs-faq">
                <v-expansion-panel v-for="f in faq" :key="f.q" rounded="lg">
                  <v-expansion-panel-title class="text-wrap">{{ f.q }}</v-expansion-panel-title>
                  <v-expansion-panel-text>{{ f.a }}</v-expansion-panel-text>
                </v-expansion-panel>
              </v-expansion-panels>
            </template>
          </v-card-text>
        </v-card>
      </v-col>
    </v-row>
  </div>
</template>

<script setup>
import { ref, computed, onMounted, onBeforeUnmount, nextTick } from 'vue'
import { useAuthStore } from '../stores/auth'

const authStore = useAuthStore()
const query = ref('')
const activeId = ref('start')
const mobileSection = ref('start')

const sections = [
  { id: 'start', icon: 'mdi-rocket-launch-outline', title: 'Начало работы', subtitle: 'Регистрация, вход и первая заявка', keywords: 'регистрация вход пароль email начало' },
  { id: 'roles', icon: 'mdi-account-group-outline', title: 'Роли и доступ', subtitle: 'Кто что может делать в системе', keywords: 'роль клиент менеджер эксперт администратор гость права' },
  { id: 'create', icon: 'mdi-file-document-edit-outline', title: 'Создание заявки', subtitle: 'Типы заявок и заполнение формы', keywords: 'создать заявка форма тип тяжелая легкая отказное паспорт ту заявитель изготовитель' },
  { id: 'list', icon: 'mdi-format-list-bulleted', title: 'Работа со списком заявок', subtitle: 'Поиск, сортировка, фильтры и действия', keywords: 'список поиск сортировка фильтр экспорт fsa редактировать эксперт' },
  { id: 'statuses', icon: 'mdi-progress-check', title: 'Статусы заявок', subtitle: 'Жизненный цикл заявки', keywords: 'статус черновик работе утверждении подтверждена отклонена выполнена' },
  { id: 'documents', icon: 'mdi-file-certificate-outline', title: 'Документы', subtitle: 'Счета, декларации и сертификаты', keywords: 'счет сертификат еас экспорт декларация документ скачать' },
  { id: 'account', icon: 'mdi-account-circle-outline', title: 'Личный кабинет и профиль', subtitle: 'Данные компании и история', keywords: 'кабинет профиль реквизиты выход' },
  { id: 'admin', icon: 'mdi-shield-account-outline', title: 'Администрирование', subtitle: 'Права доступа и назначение экспертов', keywords: 'настройки администратор права доступ пользователи' },
  { id: 'viewas', icon: 'mdi-account-eye-outline', title: 'Просмотр глазами роли', subtitle: 'Как администратор видит интерфейс другого пользователя', keywords: 'смотреть как роль имперсонация администратор глазами' },
  { id: 'journal', icon: 'mdi-format-list-text', title: 'Журнал запросов', subtitle: 'Кто вошёл, кто принял, кто отклонил', keywords: 'запросы журнал аудит лог действия вход' },
  { id: 'simulation', icon: 'mdi-account-group-outline', title: 'Эмуляция работы портала', subtitle: 'До 100 виртуальных пользователей', keywords: 'эмуляция симуляция пользователи демо' },
  { id: 'backend', icon: 'mdi-server-network', title: 'Backend, Temporal и безопасность', subtitle: 'Режимы работы, JWT, Docker', keywords: 'backend temporal postgres docker jwt токен режим демо сервер' },
  { id: 'faq', icon: 'mdi-help-circle-outline', title: 'Частые вопросы', subtitle: 'Ответы на типовые вопросы', keywords: 'вопрос faq помощь' }
]

const roles = [
  { name: 'Гость', icon: 'mdi-account-outline', color: 'grey', can: 'Просмотр главной страницы, новостей, раздела «О нас» и документации; регистрация и вход.' },
  { name: 'Клиент', icon: 'mdi-account', color: 'primary', can: 'Создание и редактирование своих заявок, скачивание счетов, личный кабинет и профиль.' },
  { name: 'Менеджер', icon: 'mdi-account-tie', color: 'info', can: 'Заявки клиентов, назначение экспертов, отправка в FSA, выпуск сертификатов, журнал запросов и эмуляция.' },
  { name: 'Эксперт', icon: 'mdi-account-hard-hat', color: 'warning', can: 'Просмотр заявок, взятие заявки в работу, утверждение или отклонение по результатам экспертизы.' },
  { name: 'Администратор', icon: 'mdi-shield-account', color: 'error', can: 'Полный доступ: все заявки, назначение экспертов, журнал запросов, эмуляция, просмотр системы глазами любой роли, права доступа.' }
]

const types = [
  { icon: 'mdi-factory', title: 'Тяжёлая промышленность', text: 'Оборудование, машины, ТР ТС 004, 010, 020, 032.' },
  { icon: 'mdi-tshirt-crew', title: 'Лёгкая промышленность', text: 'Одежда, обувь, текстиль, ТР ТС 017.' },
  { icon: 'mdi-file-document-outline', title: 'Отказные письма', text: 'Для продукции, не подлежащей обязательной сертификации.' },
  { icon: 'mdi-book-open-variant', title: 'Руководства по эксплуатации', text: 'Разработка технической документации.' },
  { icon: 'mdi-card-account-details', title: 'Паспорт продукции', text: 'Оформление паспорта изделия.' },
  { icon: 'mdi-shield-check', title: 'Обоснование безопасности', text: 'Документ для оборудования по ТР ТС 010.' },
  { icon: 'mdi-file-cog', title: 'ТУ', text: 'Разработка технических условий.' }
]

const listActions = [
  { icon: 'mdi-tab', name: 'Вкладки', text: 'Фильтр заявок по типу: «Все», «Лёгкая промышленность», «Тяжёлая промышленность» и т. д.' },
  { icon: 'mdi-magnify', name: 'Поиск', text: 'Поиск по номеру, названию, клиенту, менеджеру или эксперту.' },
  { icon: 'mdi-sort-clock-descending', name: 'Сортировка', text: 'Переключение «Сначала новые» / «Сначала старые».' },
  { icon: 'mdi-pencil', name: 'Редактировать', text: 'Открывает форму заявки для изменения данных.' },
  { icon: 'mdi-account-plus', name: 'Назначить эксперта', text: 'Администратор выбирает эксперта для заявки.' },
  { icon: 'mdi-hand-back-right', name: 'Взять в работу', text: 'Эксперт закрепляет заявку за собой.' },
  { icon: 'mdi-send', name: 'Отправить в работу', text: 'Клиент или менеджер передаёт черновик в работу; автоматически выставляется счёт.' },
  { icon: 'mdi-check-decagram', name: 'Утвердить / Отклонить', text: 'Эксперт принимает решение; при отклонении указывается причина, клиент её видит.' },
  { icon: 'mdi-certificate', name: 'Выпустить сертификат', text: 'После утверждения менеджер выпускает сертификат ЕАЭС, заявка становится «Выполнена».' },
  { icon: 'mdi-timeline-clock-outline', name: 'История', text: 'Все события заявки с датой, временем и исполнителем.' },
  { icon: 'mdi-file-export', name: 'Экспорт выбранных', text: 'Скачивание деклараций по отмеченным заявкам.' },
  { icon: 'mdi-send', name: 'Отправить в FSA', text: 'Отправка отмеченных заявок в Росаккредитацию (статус «На утверждении»).' }
]

const statuses = [
  { name: 'Черновик', color: 'grey', text: 'Заявка создана, но ещё не передана в работу.' },
  { name: 'В работе', color: 'info', text: 'Заявку обрабатывает менеджер или эксперт.' },
  { name: 'На утверждении', color: 'warning', text: 'Заявка отправлена в FSA и ожидает решения.' },
  { name: 'Подтверждена', color: 'success', text: 'Заявка утверждена экспертом или менеджером.' },
  { name: 'Отклонена', color: 'error', text: 'Заявка отклонена; исправьте данные и отправьте повторно.' },
  { name: 'Выполнена', color: 'success', text: 'Работы завершены, документы готовы.' }
]

const faq = [
  { q: 'Как изменить уже созданную заявку?', a: 'Откройте раздел «Заявки» и нажмите «Редактировать» в карточке заявки. Внесите изменения и нажмите «Сохранить».' },
  { q: 'Почему я не вижу кнопку «Создать заявку»?', a: 'Создавать заявки могут клиенты, менеджеры и администраторы. Эксперты работают только с существующими заявками.' },
  { q: 'Где скачать счёт на оплату?', a: 'В карточке заявки нажмите «Счёт» — файл DOCX сохранится на ваш компьютер.' },
  { q: 'Как назначить эксперта?', a: 'Администратор нажимает «Назначить эксперта» в карточке заявки и выбирает эксперта из списка.' },
  { q: 'Почему кнопка действия не видна или возвращает ошибку?', a: 'Кнопки показываются по тем же бизнес-правилам, что проверяет Temporal: например, в FSA нельзя отправить заявку без эксперта, а сертификат выпускается только после утверждения. Причина отказа видна во всплывающем сообщении и в журнале запросов.' },
  { q: 'Где посмотреть, кто принял или отклонил заявку?', a: 'Кнопка «История» в карточке заявки показывает все события. Полный список действий всех пользователей находится в разделе «Запросы».' },
  { q: 'Как изменить права доступа ролей?', a: 'Администратор открывает «Настройки», отмечает доступные страницы для каждой роли и сохраняет изменения.' }
]

const filteredSections = computed(() => {
  const q = (query.value || '').trim().toLowerCase()
  if (!q) return sections
  return sections.filter(s => `${s.title} ${s.subtitle} ${s.keywords}`.toLowerCase().includes(q))
})

const scrollTo = (id) => {
  activeId.value = id
  mobileSection.value = id
  const el = document.getElementById(`doc-${id}`)
  if (el) {
    const top = el.getBoundingClientRect().top + window.scrollY - 80
    window.scrollTo({ top, behavior: 'smooth' })
  }
}

let observer
onMounted(async () => {
  await nextTick()
  if (!('IntersectionObserver' in window)) return
  observer = new IntersectionObserver((entries) => {
    const visible = entries.filter(e => e.isIntersecting).sort((a, b) => a.boundingClientRect.top - b.boundingClientRect.top)
    if (visible[0]) activeId.value = visible[0].target.id.replace('doc-', '')
  }, { rootMargin: '-80px 0px -60% 0px' })
  document.querySelectorAll('.docs-section').forEach(el => observer.observe(el))
})
onBeforeUnmount(() => observer?.disconnect())
</script>

<style scoped>
.docs-page {
  max-width: 1200px;
  margin: 0 auto;
}

.docs-hero {
  display: flex;
  align-items: center;
  flex-wrap: wrap;
  gap: 16px 20px;
  padding: 28px;
  border-radius: 28px;
  background: rgb(var(--v-theme-primary-container));
  color: rgb(var(--v-theme-on-primary-container));
}

.docs-hero__icon {
  width: 56px;
  height: 56px;
  border-radius: 16px;
  display: grid;
  place-items: center;
  background: rgb(var(--v-theme-primary));
  color: rgb(var(--v-theme-on-primary));
  flex-shrink: 0;
}

.docs-hero__text {
  flex: 1 1 260px;
  min-width: 0;
}

.docs-hero__search {
  flex: 1 1 280px;
  max-width: 380px;
}

.docs-toc {
  position: sticky;
  top: 80px;
  background: rgb(var(--v-theme-surface-container-low));
}

.docs-section {
  scroll-margin-top: 80px;
  background: rgb(var(--v-theme-surface));
  border: 1px solid rgb(var(--v-theme-outline-variant));
}

.docs-body {
  font-size: 15px;
  line-height: 1.65;
  overflow-wrap: anywhere;
}

.docs-body p { margin-bottom: 12px; }
.docs-body ul, .docs-body ol { padding-left: 22px; margin-bottom: 8px; }
.docs-body li { margin-bottom: 6px; }

.docs-h3 {
  font-size: 16px;
  font-weight: 500;
  margin: 20px 0 8px;
}

.docs-types, .docs-statuses {
  display: grid;
  grid-template-columns: repeat(auto-fill, minmax(200px, 1fr));
  gap: 12px;
  margin: 12px 0 8px;
}

.docs-type, .docs-status {
  padding: 16px;
  border-radius: 16px;
  background: rgb(var(--v-theme-surface-container-low));
  min-width: 0;
}

.docs-body code {
  font-size: 13px;
  background: rgb(var(--v-theme-surface-container));
  padding: 1px 6px;
  border-radius: 6px;
}

.docs-code {
  background: rgb(var(--v-theme-surface-container));
  border-radius: 12px;
  padding: 12px 16px;
  font-size: 13px;
  overflow-x: auto;
  margin-bottom: 12px;
}

.docs-table-wrap {
  overflow-x: auto;
  border-radius: 16px;
  border: 1px solid rgb(var(--v-theme-outline-variant));
}

.docs-table td {
  vertical-align: top;
  padding-top: 10px !important;
  padding-bottom: 10px !important;
}

.docs-faq :deep(.v-expansion-panel) {
  background: rgb(var(--v-theme-surface-container-low));
}

@media (max-width: 600px) {
  .docs-hero { padding: 20px; border-radius: 20px; }
  .docs-hero__search { max-width: none; }
}
</style>
