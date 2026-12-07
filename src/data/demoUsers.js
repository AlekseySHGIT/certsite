// 100 demo accounts: 60 clients, 20 experts, 12 managers, 8 admins
// (25 hand-written + 75 generated deterministically).
// Password = e-mail. Keep in sync with server/src/shared/demoUsers.ts
// (the backend seeds the same accounts into PostgreSQL).

const company = (id, email, name, inn, city, director, extra = {}) => ({
  id,
  email,
  password: email,
  name,
  role: 'client',
  companyName: name,
  inn,
  ogrn: `1${inn}${inn.slice(0, 2)}`.slice(0, 13),
  legalAddress: `г. ${city}, ул. Промышленная, д. ${inn.slice(-2)}`,
  physicalAddress: `г. ${city}, ул. Промышленная, д. ${inn.slice(-2)}`,
  phone: `+7 (495) ${inn.slice(0, 3)}-${inn.slice(3, 5)}-${inn.slice(5, 7)}`,
  directorName: director,
  position: 'Генеральный директор',
  assignedClients: [],
  ...extra
})

const BASE_USERS = [
  // admins (2)
  { id: 3, email: 'admin@admin.cc', password: 'admin@admin.cc', name: 'Администратор', role: 'admin', position: 'Администратор системы' },
  { id: 8, email: 'admin2@certsite.cc', password: 'admin2@certsite.cc', name: 'Ольга Смирнова', role: 'admin', position: 'Руководитель центра' },
  // managers (3)
  {
    id: 1, email: 'manager@manager.cc', password: 'manager@manager.cc', name: 'Мария Иванова', role: 'manager',
    companyName: 'ООО "ПромБезопасность"', phone: '+7 (495) 123-45-67', inn: '7701234567', ogrn: '1234567890123',
    physicalAddress: 'г.Москва, Романшково - Уделеный проезд, д.10 офис 324', legalAddress: 'г.Москва, Романшково - Уделеный проезд, д.10 офис 324',
    position: 'Менеджер по работе с клиентами', assignedClients: []
  },
  { id: 9, email: 'manager2@certsite.cc', password: 'manager2@certsite.cc', name: 'Илья Петров', role: 'manager', position: 'Менеджер', phone: '+7 (495) 123-45-68', assignedClients: [] },
  { id: 10, email: 'manager3@certsite.cc', password: 'manager3@certsite.cc', name: 'Виктор Сидоров', role: 'manager', position: 'Старший менеджер', phone: '+7 (495) 123-45-69', assignedClients: [] },
  // experts (5)
  { id: 4, email: 'expert@expert.cc', password: 'expert@expert.cc', name: 'Петр Николаевич', role: 'expert', phone: '+7 (495) 234-56-78', position: 'Эксперт', specialization: 'Легкая промышленность' },
  { id: 5, email: 'expert2@expert.cc', password: 'expert2@expert.cc', name: 'Иван Сергеевич', role: 'expert', position: 'Эксперт', specialization: 'Тяжелая промышленность' },
  { id: 11, email: 'expert3@certsite.cc', password: 'expert3@certsite.cc', name: 'Анна Кузнецова', role: 'expert', position: 'Эксперт', specialization: 'Пищевая продукция' },
  { id: 12, email: 'expert4@certsite.cc', password: 'expert4@certsite.cc', name: 'Дмитрий Орлов', role: 'expert', position: 'Эксперт', specialization: 'Электрооборудование' },
  { id: 13, email: 'expert5@certsite.cc', password: 'expert5@certsite.cc', name: 'Елена Волкова', role: 'expert', position: 'Эксперт', specialization: 'Детские товары' },
  // clients (15)
  company(2, 'client@client.cc', 'ООО «Ромашка»', '7701000001', 'Москва', 'Иванов И.И.'),
  company(6, 'client1@client.cc', 'ООО "Прямой Клиент"', '7701111111', 'Москва', 'Сергеев С.С.', {
    role: 'client_group_1', physicalAddress: 'г.Москва, Прямая ул., д.1', legalAddress: 'г.Москва, Прямая ул., д.1', phone: '+7 (495) 111-11-11', ogrn: '1111111111111', position: 'Директор'
  }),
  company(7, 'client2@client.cc', 'ООО "Посредник"', '7702222222', 'Москва', 'Павлов П.П.', {
    role: 'client_group_2', physicalAddress: 'г.Москва, Посредническая ул., д.2', legalAddress: 'г.Москва, Посредническая ул., д.2', phone: '+7 (495) 222-22-22', ogrn: '2222222222222', position: 'Директор',
    assignedClients: [
      { name: 'ООО "Клиент 1"', inn: '7703333333', ogrn: '3333333333333' },
      { name: 'ООО "Клиент 2"', inn: '7704444444', ogrn: '4444444444444' }
    ]
  }),
  company(14, 'client3@certsite.cc', 'ООО «ПромТехСервис»', '7712345678', 'Москва', 'Кузьмин А.В.'),
  company(15, 'client4@certsite.cc', 'ЗАО «ТехноСвет»', '7723456789', 'Санкт-Петербург', 'Белов Н.А.'),
  company(16, 'client5@certsite.cc', 'ООО «МебельСтиль»', '5678901234', 'Казань', 'Гришин Д.О.'),
  company(17, 'client6@certsite.cc', 'ИП Смирнова Е.В.', '9876543210', 'Тверь', 'Смирнова Е.В.'),
  company(18, 'client7@certsite.cc', 'ООО «Продукт-Плюс»', '7734567890', 'Москва', 'Лебедев К.М.'),
  company(19, 'client8@certsite.cc', 'ООО «БьютиЛайн»', '1357924680', 'Екатеринбург', 'Морозова Т.Г.'),
  company(20, 'client9@certsite.cc', 'ООО «СтройМастер»', '2468013579', 'Новосибирск', 'Фёдоров Р.Л.'),
  company(21, 'client10@certsite.cc', 'ЗАО «ЭлектроТех»', '9876123450', 'Самара', 'Никитин В.П.'),
  company(22, 'client11@certsite.cc', 'ООО «ВкусноЕда»', '1234098765', 'Краснодар', 'Андреева О.Н.'),
  company(23, 'client12@certsite.cc', 'ИП Козлов Д.А.', '5678901230', 'Ярославль', 'Козлов Д.А.'),
  company(24, 'client13@certsite.cc', 'ООО «АвтоДеталь»', '9081726354', 'Тольятти', 'Егоров М.С.'),
  company(25, 'client14@certsite.cc', 'ООО «ДетскийМир-Про»', '6677889900', 'Москва', 'Соколова А.И.')
]

// ---- deterministic generator for the remaining 75 accounts (same as server/src/shared/demoUsers.ts)
const FIRST = ['Алексей', 'Мария', 'Сергей', 'Ольга', 'Андрей', 'Наталья', 'Дмитрий', 'Екатерина', 'Павел', 'Ирина', 'Михаил', 'Татьяна', 'Николай', 'Светлана', 'Артём', 'Юлия']
const LAST = ['Смирнов', 'Кузнецов', 'Попов', 'Васильев', 'Соколов', 'Михайлов', 'Новиков', 'Фёдоров', 'Морозов', 'Волков', 'Алексеев', 'Лебедев', 'Семёнов', 'Егоров', 'Павлов', 'Козлов', 'Степанов', 'Николаев']
const FEMALE = new Set(['Мария', 'Ольга', 'Наталья', 'Екатерина', 'Ирина', 'Татьяна', 'Светлана', 'Юлия'])
const personName = (i) => {
  const f = FIRST[i % FIRST.length]
  const l = LAST[(i * 7) % LAST.length]
  return `${f} ${FEMALE.has(f) ? l + 'а' : l}`
}
const COMPANY_WORDS = ['Альфа', 'Вектор', 'Гранит', 'Меридиан', 'Прогресс', 'Север', 'Орион', 'Ресурс', 'Стандарт', 'ТехноПром', 'Энергия', 'Азимут', 'Кристалл', 'Импульс', 'Горизонт', 'Спектр', 'Континент', 'Лидер', 'Магистраль', 'Эталон']
const COMPANY_KIND = ['ООО', 'АО', 'ООО', 'ЗАО', 'ООО', 'ИП']
const CITIES = ['Москва', 'Санкт-Петербург', 'Казань', 'Екатеринбург', 'Новосибирск', 'Нижний Новгород', 'Самара', 'Ростов-на-Дону', 'Уфа', 'Пермь', 'Воронеж', 'Тула']
const SPECIALIZATIONS = ['Легкая промышленность', 'Тяжелая промышленность', 'Пищевая продукция', 'Электрооборудование', 'Детские товары', 'Мебель', 'Косметика', 'Строительные материалы']

function generated() {
  const out = []
  let id = 26
  const u = (email, name, role, extra = {}) => out.push({ id: id++, email, password: email, name, role, assignedClients: [], ...extra })
  for (let n = 3; n <= 8; n++) u(`admin${n}@certsite.cc`, personName(n * 5), 'admin', { position: 'Администратор' })
  for (let n = 4; n <= 12; n++) u(`manager${n}@certsite.cc`, personName(n * 3 + 1), 'manager', { position: 'Менеджер', phone: `+7 (495) 200-${String(10 + n).padStart(2, '0')}-00` })
  for (let n = 6; n <= 20; n++) u(`expert${n}@certsite.cc`, personName(n * 11 + 2), 'expert', { position: 'Эксперт', specialization: SPECIALIZATIONS[n % SPECIALIZATIONS.length] })
  for (let n = 15; n <= 59; n++) {
    const kind = COMPANY_KIND[n % COMPANY_KIND.length]
    const name = kind === 'ИП' ? `ИП ${personName(n).split(' ')[1]} ${personName(n)[0]}.` : `${kind} «${COMPANY_WORDS[n % COMPANY_WORDS.length]}-${n}»`
    const inn = String(7700000000 + n * 104729).slice(0, 10)
    const c = company(id++, `client${n}@certsite.cc`, name, inn, CITIES[n % CITIES.length], personName(n + 40))
    out.push(c)
  }
  return out
}

export const DEMO_USERS = [...BASE_USERS, ...generated()]

export const ROLE_NAMES = {
  admin: 'Администратор',
  manager: 'Менеджер',
  expert: 'Эксперт',
  client: 'Клиент',
  guest: 'Гость',
  system: 'Система'
}

export const baseRole = (role) => (role && role.startsWith('client_group_') ? 'client' : role || 'guest')

export const SAMPLE_PRODUCTS = [
  { taskType: 'light', title: 'Декларирование одежды из текстиля', productName: 'Футболки и майки трикотажные', tnVedCode: '6109100000' },
  { taskType: 'heavy', title: 'Сертификация промышленного оборудования', productName: 'Станок токарный модели ПС-2000', tnVedCode: '8458110000' },
  { taskType: 'heavy', title: 'Сертификация насосного оборудования', productName: 'Насосы центробежные серии НЦ', tnVedCode: '8413702100' },
  { taskType: 'light', title: 'Декларирование обуви', productName: 'Обувь мужская кожаная', tnVedCode: '6403990000' },
  { taskType: 'rejection', title: 'Отказное письмо на запчасти', productName: 'Комплектующие для станков', tnVedCode: '8466930000' },
  { taskType: 'manual', title: 'Руководство по эксплуатации компрессора', productName: 'Компрессор воздушный КВ-50', tnVedCode: '8414804000' },
  { taskType: 'passport', title: 'Паспорт на электродвигатель', productName: 'Электродвигатель асинхронный АИР-80', tnVedCode: '8501520000' },
  { taskType: 'safety', title: 'Обоснование безопасности подъёмника', productName: 'Подъёмник гидравлический ПГ-3', tnVedCode: '8428909000' },
  { taskType: 'specs', title: 'Разработка ТУ на мебель', productName: 'Шкафы офисные металлические', tnVedCode: '9403100000' },
  { taskType: 'light', title: 'Декларирование детской одежды', productName: 'Комбинезоны детские утеплённые', tnVedCode: '6111209000' },
  { taskType: 'heavy', title: 'Сертификация электрооборудования', productName: 'Щиты распределительные ЩР-12', tnVedCode: '8537109100' },
  { taskType: 'light', title: 'Декларирование косметики', productName: 'Кремы для лица увлажняющие', tnVedCode: '3304990000' }
]
