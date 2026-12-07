import type { Role } from './domain.js'

/**
 * 100 demo accounts: 60 clients, 20 experts, 12 managers, 8 admins
 * (the first 25 are hand-written, the other 75 are generated deterministically).
 * Demo password = e-mail (same as in the site's demo mode). Seeded only when SEED_DEMO=true.
 * Keep in sync with src/data/demoUsers.js in the frontend.
 */
export interface DemoUser {
  email: string
  name: string
  role: Role
  profile: Record<string, unknown>
}

const company = (name: string, inn: string, city: string, director: string) => ({
  companyName: name,
  inn,
  ogrn: `1${inn}${inn.slice(0, 2)}`.slice(0, 13),
  legalAddress: `г. ${city}, ул. Промышленная, д. ${inn.slice(-2)}`,
  physicalAddress: `г. ${city}, ул. Промышленная, д. ${inn.slice(-2)}`,
  phone: `+7 (495) ${inn.slice(0, 3)}-${inn.slice(3, 5)}-${inn.slice(5, 7)}`,
  directorName: director,
  position: 'Генеральный директор'
})

const BASE_USERS: DemoUser[] = [
  // --- admins (2)
  { email: 'admin@admin.cc', name: 'Администратор', role: 'admin', profile: { position: 'Администратор системы' } },
  { email: 'admin2@certsite.cc', name: 'Ольга Смирнова', role: 'admin', profile: { position: 'Руководитель центра' } },
  // --- managers (3)
  { email: 'manager@manager.cc', name: 'Мария Иванова', role: 'manager', profile: { position: 'Менеджер по работе с клиентами', phone: '+7 (495) 123-45-67' } },
  { email: 'manager2@certsite.cc', name: 'Илья Петров', role: 'manager', profile: { position: 'Менеджер', phone: '+7 (495) 123-45-68' } },
  { email: 'manager3@certsite.cc', name: 'Виктор Сидоров', role: 'manager', profile: { position: 'Старший менеджер', phone: '+7 (495) 123-45-69' } },
  // --- experts (5)
  { email: 'expert@expert.cc', name: 'Петр Николаевич', role: 'expert', profile: { specialization: 'Легкая промышленность' } },
  { email: 'expert2@expert.cc', name: 'Иван Сергеевич', role: 'expert', profile: { specialization: 'Тяжелая промышленность' } },
  { email: 'expert3@certsite.cc', name: 'Анна Кузнецова', role: 'expert', profile: { specialization: 'Пищевая продукция' } },
  { email: 'expert4@certsite.cc', name: 'Дмитрий Орлов', role: 'expert', profile: { specialization: 'Электрооборудование' } },
  { email: 'expert5@certsite.cc', name: 'Елена Волкова', role: 'expert', profile: { specialization: 'Детские товары' } },
  // --- clients (15)
  { email: 'client@client.cc', name: 'ООО «Ромашка»', role: 'client', profile: company('ООО «Ромашка»', '7701000001', 'Москва', 'Иванов И.И.') },
  { email: 'client1@client.cc', name: 'ООО "Прямой Клиент"', role: 'client', profile: company('ООО "Прямой Клиент"', '7701111111', 'Москва', 'Сергеев С.С.') },
  { email: 'client2@client.cc', name: 'ООО "Посредник"', role: 'client', profile: company('ООО "Посредник"', '7702222222', 'Москва', 'Павлов П.П.') },
  { email: 'client3@certsite.cc', name: 'ООО «ПромТехСервис»', role: 'client', profile: company('ООО «ПромТехСервис»', '7712345678', 'Москва', 'Кузьмин А.В.') },
  { email: 'client4@certsite.cc', name: 'ЗАО «ТехноСвет»', role: 'client', profile: company('ЗАО «ТехноСвет»', '7723456789', 'Санкт-Петербург', 'Белов Н.А.') },
  { email: 'client5@certsite.cc', name: 'ООО «МебельСтиль»', role: 'client', profile: company('ООО «МебельСтиль»', '5678901234', 'Казань', 'Гришин Д.О.') },
  { email: 'client6@certsite.cc', name: 'ИП Смирнова Е.В.', role: 'client', profile: company('ИП Смирнова Е.В.', '9876543210', 'Тверь', 'Смирнова Е.В.') },
  { email: 'client7@certsite.cc', name: 'ООО «Продукт-Плюс»', role: 'client', profile: company('ООО «Продукт-Плюс»', '7734567890', 'Москва', 'Лебедев К.М.') },
  { email: 'client8@certsite.cc', name: 'ООО «БьютиЛайн»', role: 'client', profile: company('ООО «БьютиЛайн»', '1357924680', 'Екатеринбург', 'Морозова Т.Г.') },
  { email: 'client9@certsite.cc', name: 'ООО «СтройМастер»', role: 'client', profile: company('ООО «СтройМастер»', '2468013579', 'Новосибирск', 'Фёдоров Р.Л.') },
  { email: 'client10@certsite.cc', name: 'ЗАО «ЭлектроТех»', role: 'client', profile: company('ЗАО «ЭлектроТех»', '9876123450', 'Самара', 'Никитин В.П.') },
  { email: 'client11@certsite.cc', name: 'ООО «ВкусноЕда»', role: 'client', profile: company('ООО «ВкусноЕда»', '1234098765', 'Краснодар', 'Андреева О.Н.') },
  { email: 'client12@certsite.cc', name: 'ИП Козлов Д.А.', role: 'client', profile: company('ИП Козлов Д.А.', '5678901230', 'Ярославль', 'Козлов Д.А.') },
  { email: 'client13@certsite.cc', name: 'ООО «АвтоДеталь»', role: 'client', profile: company('ООО «АвтоДеталь»', '9081726354', 'Тольятти', 'Егоров М.С.') },
  { email: 'client14@certsite.cc', name: 'ООО «ДетскийМир-Про»', role: 'client', profile: company('ООО «ДетскийМир-Про»', '6677889900', 'Москва', 'Соколова А.И.') }
]

// ---- deterministic generator for the remaining 75 accounts (keep in sync with src/data/demoUsers.js)
const FIRST = ['Алексей', 'Мария', 'Сергей', 'Ольга', 'Андрей', 'Наталья', 'Дмитрий', 'Екатерина', 'Павел', 'Ирина', 'Михаил', 'Татьяна', 'Николай', 'Светлана', 'Артём', 'Юлия']
const LAST = ['Смирнов', 'Кузнецов', 'Попов', 'Васильев', 'Соколов', 'Михайлов', 'Новиков', 'Фёдоров', 'Морозов', 'Волков', 'Алексеев', 'Лебедев', 'Семёнов', 'Егоров', 'Павлов', 'Козлов', 'Степанов', 'Николаев']
const FEMALE = new Set(['Мария', 'Ольга', 'Наталья', 'Екатерина', 'Ирина', 'Татьяна', 'Светлана', 'Юлия'])
const personName = (i: number) => {
  const f = FIRST[i % FIRST.length]
  const l = LAST[(i * 7) % LAST.length]
  return `${f} ${FEMALE.has(f) ? l + 'а' : l}`
}
const COMPANY_WORDS = ['Альфа', 'Вектор', 'Гранит', 'Меридиан', 'Прогресс', 'Север', 'Орион', 'Ресурс', 'Стандарт', 'ТехноПром', 'Энергия', 'Азимут', 'Кристалл', 'Импульс', 'Горизонт', 'Спектр', 'Континент', 'Лидер', 'Магистраль', 'Эталон']
const COMPANY_KIND = ['ООО', 'АО', 'ООО', 'ЗАО', 'ООО', 'ИП']
const CITIES = ['Москва', 'Санкт-Петербург', 'Казань', 'Екатеринбург', 'Новосибирск', 'Нижний Новгород', 'Самара', 'Ростов-на-Дону', 'Уфа', 'Пермь', 'Воронеж', 'Тула']
const SPECIALIZATIONS = ['Легкая промышленность', 'Тяжелая промышленность', 'Пищевая продукция', 'Электрооборудование', 'Детские товары', 'Мебель', 'Косметика', 'Строительные материалы']

function generated(): DemoUser[] {
  const out: DemoUser[] = []
  for (let n = 3; n <= 8; n++) out.push({ email: `admin${n}@certsite.cc`, name: personName(n * 5), role: 'admin', profile: { position: 'Администратор' } })
  for (let n = 4; n <= 12; n++) out.push({ email: `manager${n}@certsite.cc`, name: personName(n * 3 + 1), role: 'manager', profile: { position: 'Менеджер', phone: `+7 (495) 200-${String(10 + n).padStart(2, '0')}-00` } })
  for (let n = 6; n <= 20; n++) out.push({ email: `expert${n}@certsite.cc`, name: personName(n * 11 + 2), role: 'expert', profile: { specialization: SPECIALIZATIONS[n % SPECIALIZATIONS.length] } })
  for (let n = 15; n <= 59; n++) {
    const kind = COMPANY_KIND[n % COMPANY_KIND.length]
    const name = kind === 'ИП' ? `ИП ${personName(n).split(' ')[1]} ${personName(n)[0]}.` : `${kind} «${COMPANY_WORDS[n % COMPANY_WORDS.length]}-${n}»`
    const inn = String(7700000000 + n * 104729).slice(0, 10)
    out.push({ email: `client${n}@certsite.cc`, name, role: 'client', profile: company(name, inn, CITIES[n % CITIES.length], personName(n + 40)) })
  }
  return out
}

export const DEMO_USERS: DemoUser[] = [...BASE_USERS, ...generated()]

/** Sample products used by the portal simulation. */
export const SAMPLE_PRODUCTS: { taskType: string; title: string; productName: string; tnVedCode: string; regulation: string }[] = [
  { taskType: 'light', title: 'Декларирование одежды из текстиля', productName: 'Футболки и майки трикотажные', tnVedCode: '6109100000', regulation: 'ТР ТС 017/2011' },
  { taskType: 'heavy', title: 'Сертификация промышленного оборудования', productName: 'Станок токарный модели ПС-2000', tnVedCode: '8458110000', regulation: 'ТР ТС 010/2011' },
  { taskType: 'heavy', title: 'Сертификация насосного оборудования', productName: 'Насосы центробежные серии НЦ', tnVedCode: '8413702100', regulation: 'ТР ТС 010/2011' },
  { taskType: 'light', title: 'Декларирование обуви', productName: 'Обувь мужская кожаная', tnVedCode: '6403990000', regulation: 'ТР ТС 017/2011' },
  { taskType: 'rejection', title: 'Отказное письмо на запчасти', productName: 'Комплектующие для станков', tnVedCode: '8466930000', regulation: '—' },
  { taskType: 'manual', title: 'Руководство по эксплуатации компрессора', productName: 'Компрессор воздушный КВ-50', tnVedCode: '8414804000', regulation: 'ТР ТС 010/2011' },
  { taskType: 'passport', title: 'Паспорт на электродвигатель', productName: 'Электродвигатель асинхронный АИР-80', tnVedCode: '8501520000', regulation: 'ТР ТС 004/2011' },
  { taskType: 'safety', title: 'Обоснование безопасности подъёмника', productName: 'Подъёмник гидравлический ПГ-3', tnVedCode: '8428909000', regulation: 'ТР ТС 010/2011' },
  { taskType: 'specs', title: 'Разработка ТУ на мебель', productName: 'Шкафы офисные металлические', tnVedCode: '9403100000', regulation: 'ТР ТС 025/2012' },
  { taskType: 'light', title: 'Декларирование детской одежды', productName: 'Комбинезоны детские утеплённые', tnVedCode: '6111209000', regulation: 'ТР ТС 007/2011' },
  { taskType: 'heavy', title: 'Сертификация электрооборудования', productName: 'Щиты распределительные ЩР-12', tnVedCode: '8537109100', regulation: 'ТР ТС 004/2011' },
  { taskType: 'light', title: 'Декларирование косметики', productName: 'Кремы для лица увлажняющие', tnVedCode: '3304990000', regulation: 'ТР ТС 009/2011' }
]
