// One-off: adds the refined superadmin shell, dashboard and orders wording to all six locale files.
// Re-running is safe: existing keys in these two sections are overwritten with the same values.
import fs from 'node:fs/promises';

const T = (en, zh, tr, pt, es, fr) => ({ en, 'zh-CN': zh, tr, pt, es, fr });

const sections = {
  adminShell: {
    brand: T('ceriga.', 'ceriga.', 'ceriga.', 'ceriga.', 'ceriga.', 'ceriga.'),
    operations: T('Operations', '运营', 'Operasyonlar', 'Operações', 'Operaciones', 'Opérations'),
    navigation: T('Superadmin navigation', '超级管理员导航', 'Süper yönetici menüsü', 'Navegação do superadministrador', 'Navegación del superadministrador', 'Navigation super-administrateur'),
    openMenu: T('Open menu', '打开菜单', 'Menüyü aç', 'Abrir menu', 'Abrir menú', 'Ouvrir le menu'),
    workspace: T('Workspace', '工作区', 'Çalışma alanı', 'Espaço de trabalho', 'Espacio de trabajo', 'Espace de travail'),
    management: T('Management', '管理', 'Yönetim', 'Gestão', 'Gestión', 'Gestion'),
    communications: T('Communications', '沟通', 'İletişim', 'Comunicações', 'Comunicaciones', 'Communications'),
    dashboard: T('Dashboard', '仪表板', 'Panel', 'Painel', 'Panel', 'Tableau de bord'),
    orders: T('Orders', '订单', 'Siparişler', 'Pedidos', 'Pedidos', 'Commandes'),
    productionReview: T('Production review', '生产审核', 'Üretim incelemesi', 'Revisão de produção', 'Revisión de producción', 'Revue de production'),
    customerRequests: T('Customer requests', '客户请求', 'Müşteri talepleri', 'Pedidos de clientes', 'Solicitudes de clientes', 'Demandes clients'),
    manufacturers: T('Manufacturers', '制造商', 'Üreticiler', 'Fabricantes', 'Fabricantes', 'Fabricants'),
    productionCalendar: T('Production calendar', '生产日历', 'Üretim takvimi', 'Calendário de produção', 'Calendario de producción', 'Calendrier de production'),
    shipping: T('Shipping', '物流', 'Sevkiyat', 'Envio', 'Envíos', 'Expédition'),
    statistics: T('Statistics', '统计', 'İstatistikler', 'Estatísticas', 'Estadísticas', 'Statistiques'),
    crm: T('CRM', 'CRM', 'CRM', 'CRM', 'CRM', 'CRM'),
    users: T('Users', '用户', 'Kullanıcılar', 'Utilizadores', 'Usuarios', 'Utilisateurs'),
    team: T('Team & roles', '团队与角色', 'Ekip ve roller', 'Equipa e funções', 'Equipo y roles', 'Équipe et rôles'),
    pricing: T('Pricing', '定价', 'Fiyatlandırma', 'Preços', 'Precios', 'Tarification'),
    messages: T('Messages', '消息', 'Mesajlar', 'Mensagens', 'Mensajes', 'Messages'),
    notifications: T('Notifications', '通知', 'Bildirimler', 'Notificações', 'Notificaciones', 'Notifications'),
    settings: T('Settings', '设置', 'Ayarlar', 'Definições', 'Configuración', 'Paramètres'),
    logout: T('Log out', '退出登录', 'Çıkış yap', 'Terminar sessão', 'Cerrar sesión', 'Se déconnecter'),
    unread_one: T('{{count}} unread', '{{count}} 条未读', '{{count}} okunmamış', '{{count}} não lida', '{{count}} sin leer', '{{count}} non lue'),
    unread_other: T('{{count}} unread', '{{count}} 条未读', '{{count}} okunmamış', '{{count}} não lidas', '{{count}} sin leer', '{{count}} non lues'),
  },
  adminDashboard: {
    title: T('Operations overview', '运营概览', 'Operasyon özeti', 'Visão geral das operações', 'Resumen de operaciones', 'Vue d’ensemble des opérations'),
    subtitle_one: T('{{date}} · {{count}} active order', '{{date}} · {{count}} 个进行中的订单', '{{date}} · {{count}} aktif sipariş', '{{date}} · {{count}} pedido ativo', '{{date}} · {{count}} pedido activo', '{{date}} · {{count}} commande active'),
    subtitle_other: T('{{date}} · {{count}} active orders', '{{date}} · {{count}} 个进行中的订单', '{{date}} · {{count}} aktif sipariş', '{{date}} · {{count}} pedidos ativos', '{{date}} · {{count}} pedidos activos', '{{date}} · {{count}} commandes actives'),
    refresh: T('Refresh', '刷新', 'Yenile', 'Atualizar', 'Actualizar', 'Actualiser'),
    refreshing: T('Refreshing…', '正在刷新…', 'Yenileniyor…', 'A atualizar…', 'Actualizando…', 'Actualisation…'),
    createOrder: T('Create order', '创建订单', 'Sipariş oluştur', 'Criar pedido', 'Crear pedido', 'Créer une commande'),
    staleData: T('Showing the last loaded data.', '正在显示上次加载的数据。', 'Son yüklenen veriler gösteriliyor.', 'A mostrar os últimos dados carregados.', 'Se muestran los últimos datos cargados.', 'Affichage des dernières données chargées.'),
    tryAgain: T('Try again', '重试', 'Tekrar dene', 'Tentar novamente', 'Reintentar', 'Réessayer'),
    loading: T('Loading operations…', '正在加载运营数据…', 'Operasyonlar yükleniyor…', 'A carregar operações…', 'Cargando operaciones…', 'Chargement des opérations…'),
    needsAttention: T('Needs attention', '需要处理', 'İlgilenilmesi gerekenler', 'Requer atenção', 'Requiere atención', 'À traiter'),
    daysOverdue_one: T('{{count}} day overdue', '逾期 {{count}} 天', '{{count}} gün gecikti', '{{count}} dia em atraso', '{{count}} día de retraso', '{{count}} jour de retard'),
    daysOverdue_other: T('{{count}} days overdue', '逾期 {{count}} 天', '{{count}} gün gecikti', '{{count}} dias em atraso', '{{count}} días de retraso', '{{count}} jours de retard'),
    overdue: T('Overdue', '已逾期', 'Gecikmiş', 'Em atraso', 'Atrasado', 'En retard'),
    priority: T('Priority', '优先', 'Öncelikli', 'Prioritário', 'Prioritario', 'Prioritaire'),
    openOrder: T('Open order', '打开订单', 'Siparişi aç', 'Abrir pedido', 'Abrir pedido', 'Ouvrir la commande'),
    showMore_one: T('Show {{count}} more', '再显示 {{count}} 项', '{{count}} tane daha göster', 'Mostrar mais {{count}}', 'Mostrar {{count}} más', 'Afficher {{count}} de plus'),
    showMore_other: T('Show {{count}} more', '再显示 {{count}} 项', '{{count}} tane daha göster', 'Mostrar mais {{count}}', 'Mostrar {{count}} más', 'Afficher {{count}} de plus'),
    showLess: T('Show less', '收起', 'Daha az göster', 'Mostrar menos', 'Mostrar menos', 'Afficher moins'),
    tasksCapped_one: T('Showing {{shown}} of {{count}} task. Open Production review for the full queue.', '显示 {{count}} 项任务中的 {{shown}} 项。打开生产审核查看完整队列。', '{{count}} görevin {{shown}} tanesi gösteriliyor. Tam liste için Üretim incelemesini açın.', 'A mostrar {{shown}} de {{count}} tarefa. Abra a Revisão de produção para ver a fila completa.', 'Se muestran {{shown}} de {{count}} tarea. Abra Revisión de producción para ver la cola completa.', '{{shown}} tâche sur {{count}} affichée. Ouvrez la revue de production pour la file complète.'),
    tasksCapped_other: T('Showing {{shown}} of {{count}} tasks. Open Production review for the full queue.', '显示 {{count}} 项任务中的 {{shown}} 项。打开生产审核查看完整队列。', '{{count}} görevin {{shown}} tanesi gösteriliyor. Tam liste için Üretim incelemesini açın.', 'A mostrar {{shown}} de {{count}} tarefas. Abra a Revisão de produção para ver a fila completa.', 'Se muestran {{shown}} de {{count}} tareas. Abra Revisión de producción para ver la cola completa.', '{{shown}} tâches sur {{count}} affichées. Ouvrez la revue de production pour la file complète.'),
    allClear: T('Nothing needs your attention', '暂无需要处理的事项', 'İlgilenmeniz gereken bir şey yok', 'Nada requer a sua atenção', 'Nada requiere su atención', 'Rien à traiter'),
    allClearNote: T('New assignments, quotation reviews and QC submissions will appear here.', '新的分配、报价审核和质检提交将显示在这里。', 'Yeni atamalar, teklif incelemeleri ve kalite kontrol gönderimleri burada görünür.', 'Novas atribuições, revisões de cotações e submissões de CQ aparecerão aqui.', 'Las nuevas asignaciones, revisiones de cotizaciones y envíos de control de calidad aparecerán aquí.', 'Les nouvelles attributions, revues de devis et soumissions de contrôle qualité apparaîtront ici.'),
    currentWork: T('Current work', '当前工作', 'Mevcut işler', 'Trabalho atual', 'Trabajo actual', 'Travail en cours'),
    kpiActive: T('Active orders', '进行中的订单', 'Aktif siparişler', 'Pedidos ativos', 'Pedidos activos', 'Commandes actives'),
    kpiActiveNote: T('open', '进行中', 'açık', 'abertos', 'abiertos', 'ouvertes'),
    kpiAssignment: T('Awaiting assignment', '待分配', 'Atama bekleyen', 'A aguardar atribuição', 'Pendientes de asignación', 'En attente d’attribution'),
    kpiAssignmentNote: T('waiting', '等待中', 'bekliyor', 'em espera', 'en espera', 'en attente'),
    kpiQuotes: T('Quotes to review', '待审核报价', 'İncelenecek teklifler', 'Cotações a rever', 'Cotizaciones por revisar', 'Devis à examiner'),
    kpiQc: T('QC to approve', '待批准质检', 'Onaylanacak kalite kontrol', 'CQ a aprovar', 'Control de calidad por aprobar', 'Contrôles qualité à approuver'),
    kpiPendingNote: T('pending', '待处理', 'beklemede', 'pendentes', 'pendientes', 'en attente'),
    activeOrders: T('Active orders', '进行中的订单', 'Aktif siparişler', 'Pedidos ativos', 'Pedidos activos', 'Commandes actives'),
    viewAllOrders: T('View all orders', '查看所有订单', 'Tüm siparişleri gör', 'Ver todos os pedidos', 'Ver todos los pedidos', 'Voir toutes les commandes'),
    searchLabel: T('Search active orders', '搜索进行中的订单', 'Aktif siparişlerde ara', 'Pesquisar pedidos ativos', 'Buscar pedidos activos', 'Rechercher des commandes actives'),
    searchPlaceholder: T('Search order, garment or brand', '搜索订单、服装或品牌', 'Sipariş, ürün veya marka ara', 'Pesquisar pedido, peça ou marca', 'Buscar pedido, prenda o marca', 'Rechercher une commande, un vêtement ou une marque'),
    stageFilter: T('Filter by stage', '按阶段筛选', 'Aşamaya göre filtrele', 'Filtrar por fase', 'Filtrar por etapa', 'Filtrer par étape'),
    allStages: T('All stages', '所有阶段', 'Tüm aşamalar', 'Todas as fases', 'Todas las etapas', 'Toutes les étapes'),
    sortLabel: T('Sort orders', '订单排序', 'Siparişleri sırala', 'Ordenar pedidos', 'Ordenar pedidos', 'Trier les commandes'),
    newestFirst: T('Newest first', '最新优先', 'En yeni önce', 'Mais recentes primeiro', 'Más recientes primero', 'Plus récentes d’abord'),
    oldestFirst: T('Oldest first', '最早优先', 'En eski önce', 'Mais antigos primeiro', 'Más antiguos primero', 'Plus anciennes d’abord'),
    colOrder: T('Order', '订单', 'Sipariş', 'Pedido', 'Pedido', 'Commande'),
    colBrandFactory: T('Brand / factory', '品牌 / 工厂', 'Marka / fabrika', 'Marca / fábrica', 'Marca / fábrica', 'Marque / usine'),
    colStage: T('Stage', '阶段', 'Aşama', 'Fase', 'Etapa', 'Étape'),
    colValue: T('Order value', '订单金额', 'Sipariş tutarı', 'Valor do pedido', 'Valor del pedido', 'Valeur de la commande'),
    colUpdated: T('Updated', '更新时间', 'Güncellendi', 'Atualizado', 'Actualizado', 'Mise à jour'),
    unassigned: T('Unassigned', '未分配', 'Atanmamış', 'Não atribuído', 'Sin asignar', 'Non attribuée'),
    delayed: T('Delay reported', '已报告延误', 'Gecikme bildirildi', 'Atraso comunicado', 'Retraso notificado', 'Retard signalé'),
    notQuoted: T('Not quoted', '未报价', 'Teklif verilmedi', 'Sem cotação', 'Sin cotizar', 'Non chiffrée'),
    notRecorded: T('Not recorded', '未记录', 'Kaydedilmedi', 'Não registado', 'No registrado', 'Non enregistré'),
    noMatches: T('No matching orders', '没有匹配的订单', 'Eşleşen sipariş yok', 'Nenhum pedido corresponde', 'No hay pedidos coincidentes', 'Aucune commande correspondante'),
    noMatchesNote: T('Try another search or stage.', '请尝试其他搜索词或阶段。', 'Başka bir arama veya aşama deneyin.', 'Experimente outra pesquisa ou fase.', 'Pruebe otra búsqueda o etapa.', 'Essayez une autre recherche ou étape.'),
    noOrders: T('No active orders', '没有进行中的订单', 'Aktif sipariş yok', 'Sem pedidos ativos', 'No hay pedidos activos', 'Aucune commande active'),
    noOrdersNote: T('New orders will appear here once brands submit them.', '品牌提交新订单后将显示在这里。', 'Markalar gönderdiğinde yeni siparişler burada görünür.', 'Os novos pedidos aparecerão aqui quando as marcas os submeterem.', 'Los nuevos pedidos aparecerán aquí cuando las marcas los envíen.', 'Les nouvelles commandes apparaîtront ici dès que les marques les soumettront.'),
    recentActivity: T('Recent activity', '最近动态', 'Son etkinlikler', 'Atividade recente', 'Actividad reciente', 'Activité récente'),
    orderUpdated: T('Order updated', '订单已更新', 'Sipariş güncellendi', 'Pedido atualizado', 'Pedido actualizado', 'Commande mise à jour'),
    noActivity_one: T('No activity in the last {{count}} day.', '过去 {{count}} 天没有动态。', 'Son {{count}} günde etkinlik yok.', 'Sem atividade no último {{count}} dia.', 'Sin actividad en el último {{count}} día.', 'Aucune activité au cours du dernier {{count}} jour.'),
    noActivity_other: T('No activity in the last {{count}} days.', '过去 {{count}} 天没有动态。', 'Son {{count}} günde etkinlik yok.', 'Sem atividade nos últimos {{count}} dias.', 'Sin actividad en los últimos {{count}} días.', 'Aucune activité au cours des {{count}} derniers jours.'),
    performance: T('Performance', '表现', 'Performans', 'Desempenho', 'Rendimiento', 'Performance'),
    periodSummary_one: T('Last {{count}} day · {{received}} received · {{completed}} completed', '过去 {{count}} 天 · 收到 {{received}} · 完成 {{completed}}', 'Son {{count}} gün · {{received}} alındı · {{completed}} tamamlandı', 'Último {{count}} dia · {{received}} recebidos · {{completed}} concluídos', 'Último {{count}} día · {{received}} recibidos · {{completed}} completados', 'Dernier {{count}} jour · {{received}} reçues · {{completed}} terminées'),
    periodSummary_other: T('Last {{count}} days · {{received}} received · {{completed}} completed', '过去 {{count}} 天 · 收到 {{received}} · 完成 {{completed}}', 'Son {{count}} gün · {{received}} alındı · {{completed}} tamamlandı', 'Últimos {{count}} dias · {{received}} recebidos · {{completed}} concluídos', 'Últimos {{count}} días · {{received}} recibidos · {{completed}} completados', '{{count}} derniers jours · {{received}} reçues · {{completed}} terminées'),
    quoteResponse: T('Average quote response · {{hours}} h', '平均报价响应 · {{hours}} 小时', 'Ortalama teklif yanıtı · {{hours}} sa', 'Resposta média a cotações · {{hours}} h', 'Respuesta media a cotizaciones · {{hours}} h', 'Délai moyen de réponse aux devis · {{hours}} h'),
    quoteResponseNone: T('Average quote response · not enough data', '平均报价响应 · 数据不足', 'Ortalama teklif yanıtı · yeterli veri yok', 'Resposta média a cotações · dados insuficientes', 'Respuesta media a cotizaciones · datos insuficientes', 'Délai moyen de réponse aux devis · données insuffisantes'),
    updated: T('Updated {{time}} · Refreshes every 30 seconds', '更新于 {{time}} · 每 30 秒刷新', '{{time}} güncellendi · 30 saniyede bir yenilenir', 'Atualizado {{time}} · Atualiza a cada 30 segundos', 'Actualizado {{time}} · Se actualiza cada 30 segundos', 'Mis à jour {{time}} · Actualisation toutes les 30 secondes'),
  },
  adminOrders: {
    allOrders: T('All orders', '所有订单', 'Tüm siparişler', 'Todos os pedidos', 'Todos los pedidos', 'Toutes les commandes'),
    tiers_one: T('{{count}} tier', '{{count}} 个报价档位', '{{count}} fiyat seçeneği', '{{count}} escalão', '{{count}} opción', '{{count}} palier'),
    tiers_other: T('{{count}} tiers', '{{count}} 个报价档位', '{{count}} fiyat seçeneği', '{{count}} escalões', '{{count}} opciones', '{{count}} paliers'),
    units_one: T('{{count}} unit', '{{count}} 件', '{{count}} adet', '{{count}} unidade', '{{count}} unidad', '{{count}} unité'),
    units_other: T('{{count}} units', '{{count}} 件', '{{count}} adet', '{{count}} unidades', '{{count}} unidades', '{{count}} unités'),
    awaitingReview: T('Awaiting review', '待审核', 'İnceleme bekliyor', 'A aguardar revisão', 'Pendiente de revisión', 'En attente de revue'),
    note: T('Quoted values include unpaid offers. See Statistics for verified payments.', '报价金额包含未付款的报价。已核实的付款请查看统计。', 'Teklif tutarları ödenmemiş teklifleri içerir. Doğrulanmış ödemeler için İstatistikler’e bakın.', 'Os valores cotados incluem ofertas não pagas. Consulte as Estatísticas para pagamentos verificados.', 'Los valores cotizados incluyen ofertas no pagadas. Consulte Estadísticas para ver los pagos verificados.', 'Les montants chiffrés incluent les offres non payées. Consultez les Statistiques pour les paiements vérifiés.'),
    colStage: T('Stage', '阶段', 'Aşama', 'Fase', 'Etapa', 'Étape'),
    quotedValue: T('Quoted value', '报价金额', 'Teklif tutarı', 'Valor cotado', 'Valor cotizado', 'Montant chiffré'),
    nextAction: T('Next action', '下一步', 'Sonraki işlem', 'Próxima ação', 'Siguiente acción', 'Action suivante'),
    notQuoted: T('Not quoted', '未报价', 'Teklif verilmedi', 'Sem cotação', 'Sin cotizar', 'Non chiffrée'),
    quoteOverdue: T('Quote overdue · Due {{date}}', '报价已逾期 · 截止 {{date}}', 'Teklif gecikti · Son tarih {{date}}', 'Cotação em atraso · Prazo {{date}}', 'Cotización atrasada · Vence {{date}}', 'Devis en retard · Échéance {{date}}'),
    quoteDue: T('Quote due {{date}}', '报价截止 {{date}}', 'Teklif son tarihi {{date}}', 'Cotação até {{date}}', 'Cotización vence {{date}}', 'Devis attendu le {{date}}'),
    productionAuthorised: T('Production authorised', '已授权生产', 'Üretim onaylandı', 'Produção autorizada', 'Producción autorizada', 'Production autorisée'),
    sortNewest: T('Sort by newest', '按最新排序', 'En yeniye göre sırala', 'Ordenar por mais recentes', 'Ordenar por más recientes', 'Trier par plus récentes'),
    sortOldest: T('Sort by oldest', '按最早排序', 'En eskiye göre sırala', 'Ordenar por mais antigos', 'Ordenar por más antiguos', 'Trier par plus anciennes'),
    sortValueHigh: T('Sort by highest value', '按金额从高到低', 'En yüksek tutara göre sırala', 'Ordenar por valor mais alto', 'Ordenar por valor más alto', 'Trier par montant décroissant'),
    sortValueLow: T('Sort by lowest value', '按金额从低到高', 'En düşük tutara göre sırala', 'Ordenar por valor mais baixo', 'Ordenar por valor más bajo', 'Trier par montant croissant'),
    sortCustomer: T('Sort by customer', '按客户排序', 'Müşteriye göre sırala', 'Ordenar por cliente', 'Ordenar por cliente', 'Trier par client'),
  },
  adminReview: {
    modeManual: T('Assignment mode · Manual', '分配模式 · 手动', 'Atama modu · Manuel', 'Modo de atribuição · Manual', 'Modo de asignación · Manual', 'Mode d’attribution · Manuel'),
    modeAutomatic: T('Assignment mode · Automatic', '分配模式 · 自动', 'Atama modu · Otomatik', 'Modo de atribuição · Automático', 'Modo de asignación · Automático', 'Mode d’attribution · Automatique'),
    requestFilters: T('Filter assignment requests', '筛选分配请求', 'Atama taleplerini filtrele', 'Filtrar pedidos de atribuição', 'Filtrar solicitudes de asignación', 'Filtrer les demandes d’attribution'),
    reviewAssignments: T('Review assignments · {{count}}', '审核分配 · {{count}}', 'Atamaları incele · {{count}}', 'Rever atribuições · {{count}}', 'Revisar asignaciones · {{count}}', 'Examiner les attributions · {{count}}'),
    searchRequests: T('Search order, brand or factory', '搜索订单、品牌或工厂', 'Sipariş, marka veya fabrika ara', 'Pesquisar pedido, marca ou fábrica', 'Buscar pedido, marca o fábrica', 'Rechercher une commande, une marque ou une usine'),
    sortPriority: T('Sort · Overdue first', '排序 · 逾期优先', 'Sırala · Önce gecikenler', 'Ordenar · Em atraso primeiro', 'Ordenar · Atrasados primero', 'Trier · En retard d’abord'),
    sortTime: T('Sort · Time remaining', '排序 · 剩余时间', 'Sırala · Kalan süre', 'Ordenar · Tempo restante', 'Ordenar · Tiempo restante', 'Trier · Temps restant'),
    sortFactoryAsc: T('Sort · Manufacturer A–Z', '排序 · 制造商 A–Z', 'Sırala · Üretici A–Z', 'Ordenar · Fabricante A–Z', 'Ordenar · Fabricante A–Z', 'Trier · Fabricant A–Z'),
    sortFactoryDesc: T('Sort · Manufacturer Z–A', '排序 · 制造商 Z–A', 'Sırala · Üretici Z–A', 'Ordenar · Fabricante Z–A', 'Ordenar · Fabricante Z–A', 'Trier · Fabricant Z–A'),
    factoryStatus: T('Factory status · {{status}}', '工厂状态 · {{status}}', 'Fabrika durumu · {{status}}', 'Estado da fábrica · {{status}}', 'Estado de la fábrica · {{status}}', 'Statut de l’usine · {{status}}'),
    noQuotes: T('No quotations awaiting review', '没有待审核的报价', 'İnceleme bekleyen teklif yok', 'Nenhuma cotação a aguardar revisão', 'No hay cotizaciones pendientes de revisión', 'Aucun devis en attente de revue'),
    noQuotesNote: T('Manufacturer quotes will appear here when they are ready for a decision.', '制造商报价可供决策时将显示在这里。', 'Üretici teklifleri karar için hazır olduğunda burada görünür.', 'As cotações dos fabricantes aparecerão aqui quando estiverem prontas para decisão.', 'Las cotizaciones de los fabricantes aparecerán aquí cuando estén listas para decidir.', 'Les devis des fabricants apparaîtront ici lorsqu’ils seront prêts pour une décision.'),
    searchQc: T('Search QC by order, garment or factory', '按订单、服装或工厂搜索质检', 'Kalite kontrolü sipariş, ürün veya fabrikaya göre ara', 'Pesquisar CQ por pedido, peça ou fábrica', 'Buscar control de calidad por pedido, prenda o fábrica', 'Rechercher un contrôle qualité par commande, vêtement ou usine'),
    refreshReports: T('Refresh reports', '刷新报告', 'Raporları yenile', 'Atualizar relatórios', 'Actualizar informes', 'Actualiser les rapports'),
    qcEmptyNote: T('New reports appear when manufacturers submit QC.', '制造商提交质检后，新报告将显示在这里。', 'Üreticiler kalite kontrol gönderdiğinde yeni raporlar görünür.', 'Novos relatórios aparecem quando os fabricantes submetem o CQ.', 'Los nuevos informes aparecen cuando los fabricantes envían el control de calidad.', 'Les nouveaux rapports apparaissent lorsque les fabricants soumettent le contrôle qualité.'),
    showAllReports: T('Show all reports', '显示所有报告', 'Tüm raporları göster', 'Mostrar todos os relatórios', 'Mostrar todos los informes', 'Afficher tous les rapports'),
    compareQuotes: T('Compare manufacturer quotes', '比较制造商报价', 'Üretici tekliflerini karşılaştır', 'Comparar cotações dos fabricantes', 'Comparar cotizaciones de fabricantes', 'Comparer les devis des fabricants'),
    quoteDetail: T('Quote detail', '报价详情', 'Teklif ayrıntısı', 'Detalhe da cotação', 'Detalle de la cotización', 'Détail du devis'),
    eligibility: T('Eligibility', '资格', 'Uygunluk', 'Elegibilidade', 'Idoneidad', 'Éligibilité'),
    quantity: T('Quantity', '数量', 'Miktar', 'Quantidade', 'Cantidad', 'Quantité'),
    unitCost: T('Unit cost', '单价', 'Birim maliyet', 'Custo unitário', 'Costo unitario', 'Coût unitaire'),
    manufacturerTotal: T('Manufacturer total', '制造商总价', 'Üretici toplamı', 'Total do fabricante', 'Total del fabricante', 'Total fabricant'),
    lowerCost: T('Lower cost', '成本更低', 'Daha düşük maliyet', 'Custo mais baixo', 'Menor costo', 'Coût inférieur'),
    leadTime: T('Lead time', '交货期', 'Teslim süresi', 'Prazo de entrega', 'Plazo de entrega', 'Délai'),
    workingDays_one: T('{{count}} working day', '{{count}} 个工作日', '{{count}} iş günü', '{{count}} dia útil', '{{count}} día hábil', '{{count}} jour ouvré'),
    workingDays_other: T('{{count}} working days', '{{count}} 个工作日', '{{count}} iş günü', '{{count}} dias úteis', '{{count}} días hábiles', '{{count}} jours ouvrés'),
    shorterLead: T('Shorter lead time', '交货期更短', 'Daha kısa teslim süresi', 'Prazo mais curto', 'Plazo más corto', 'Délai plus court'),
    comments: T('Comments', '备注', 'Yorumlar', 'Comentários', 'Comentarios', 'Commentaires'),
    selectFactory: T('Select {{factory}}', '选择 {{factory}}', '{{factory}} seç', 'Selecionar {{factory}}', 'Seleccionar {{factory}}', 'Choisir {{factory}}'),
    confirmFactory: T('Choose {{factory}} for this order?', '为此订单选择 {{factory}}？', 'Bu sipariş için {{factory}} seçilsin mi?', 'Escolher {{factory}} para este pedido?', '¿Elegir {{factory}} para este pedido?', 'Choisir {{factory}} pour cette commande ?'),
    customerOffer: T('Customer offer', '客户报价', 'Müşteri teklifi', 'Oferta ao cliente', 'Oferta al cliente', 'Offre client'),
    customerOfferNote: T('Review currency, customer price, shipping and quote expiry before sending.', '发送前请检查币种、客户价格、运费和报价有效期。', 'Göndermeden önce para birimini, müşteri fiyatını, kargoyu ve teklif geçerlilik süresini kontrol edin.', 'Reveja a moeda, o preço ao cliente, o envio e a validade da cotação antes de enviar.', 'Revise la moneda, el precio al cliente, el envío y la caducidad de la cotización antes de enviar.', 'Vérifiez la devise, le prix client, la livraison et l’échéance du devis avant l’envoi.'),
  },
  adminRequests: {
    needsReview: T('Needs review', '待审核', 'İnceleme bekliyor', 'Requer revisão', 'Requiere revisión', 'À examiner'),
    awaitingBrand: T('Awaiting brand', '等待品牌', 'Marka bekleniyor', 'A aguardar a marca', 'Esperando a la marca', 'En attente de la marque'),
    resolved: T('Resolved', '已解决', 'Çözüldü', 'Resolvido', 'Resuelto', 'Résolu'),
    all: T('All requests', '所有请求', 'Tüm talepler', 'Todos os pedidos', 'Todas las solicitudes', 'Toutes les demandes'),
    statusNeedsReview: T('Needs Ceriga review', '需 Ceriga 审核', 'Ceriga incelemesi gerekiyor', 'Requer revisão da Ceriga', 'Requiere revisión de Ceriga', 'À examiner par Ceriga'),
    statusBrandReplied: T('Brand replied', '品牌已回复', 'Marka yanıtladı', 'A marca respondeu', 'La marca respondió', 'La marque a répondu'),
    statusClarification: T('Clarification requested', '已请求澄清', 'Açıklama istendi', 'Esclarecimento pedido', 'Aclaración solicitada', 'Précision demandée'),
    statusApproved: T('Approved by Ceriga', 'Ceriga 已批准', 'Ceriga onayladı', 'Aprovado pela Ceriga', 'Aprobado por Ceriga', 'Approuvé par Ceriga'),
    statusAwaitingBrand: T('Awaiting brand response', '等待品牌回复', 'Marka yanıtı bekleniyor', 'A aguardar resposta da marca', 'Esperando respuesta de la marca', 'En attente de la réponse de la marque'),
    statusResolved: T('Resolved', '已解决', 'Çözüldü', 'Resolvido', 'Resuelto', 'Résolu'),
    statusDeclined: T('Declined', '已拒绝', 'Reddedildi', 'Recusado', 'Rechazado', 'Refusé'),
    minutes_one: T('{{count}} min', '{{count}} 分钟', '{{count}} dk', '{{count}} min', '{{count}} min', '{{count}} min'),
    minutes_other: T('{{count}} min', '{{count}} 分钟', '{{count}} dk', '{{count}} min', '{{count}} min', '{{count}} min'),
    hours_one: T('{{count}} hour', '{{count}} 小时', '{{count}} saat', '{{count}} hora', '{{count}} hora', '{{count}} heure'),
    hours_other: T('{{count}} hours', '{{count}} 小时', '{{count}} saat', '{{count}} horas', '{{count}} horas', '{{count}} heures'),
    days_one: T('{{count}} day', '{{count}} 天', '{{count}} gün', '{{count}} dia', '{{count}} día', '{{count}} jour'),
    days_other: T('{{count}} days', '{{count}} 天', '{{count}} gün', '{{count}} dias', '{{count}} días', '{{count}} jours'),
    priceProposed: T('{{from}} → {{to}} proposed', '建议 {{from}} → {{to}}', '{{from}} → {{to}} önerildi', '{{from}} → {{to}} proposto', '{{from}} → {{to}} propuesto', '{{from}} → {{to}} proposé'),
    noPriceChange: T('No price change', '价格无变化', 'Fiyat değişikliği yok', 'Sem alteração de preço', 'Sin cambio de precio', 'Aucun changement de prix'),
    openOrder: T('Open order', '打开订单', 'Siparişi aç', 'Abrir pedido', 'Abrir pedido', 'Ouvrir la commande'),
    manufacturerRequest: T('Manufacturer request', '制造商请求', 'Üretici talebi', 'Pedido do fabricante', 'Solicitud del fabricante', 'Demande du fabricant'),
    requestedChange: T('Requested change', '请求的变更', 'İstenen değişiklik', 'Alteração pedida', 'Cambio solicitado', 'Modification demandée'),
    field: T('Change', '变更', 'Değişiklik', 'Alteração', 'Cambio', 'Modification'),
    original: T('Original', '原始', 'Orijinal', 'Original', 'Original', 'Original'),
    proposed: T('Proposed', '建议', 'Önerilen', 'Proposto', 'Propuesto', 'Proposé'),
    noProposal: T('No specific change proposed.', '未提出具体变更。', 'Belirli bir değişiklik önerilmedi.', 'Nenhuma alteração específica proposta.', 'No se propuso ningún cambio concreto.', 'Aucune modification précise proposée.'),
    priceNote: T('Original terms remain in effect until the brand accepts the change.', '在品牌接受变更之前，原始条款仍然有效。', 'Marka değişikliği kabul edene kadar orijinal koşullar geçerlidir.', 'Os termos originais mantêm-se até a marca aceitar a alteração.', 'Los términos originales siguen vigentes hasta que la marca acepte el cambio.', 'Les conditions initiales restent en vigueur jusqu’à ce que la marque accepte la modification.'),
    termsNote: T('Original terms remain in effect.', '原始条款仍然有效。', 'Orijinal koşullar geçerliliğini korur.', 'Os termos originais mantêm-se.', 'Los términos originales siguen vigentes.', 'Les conditions initiales restent en vigueur.'),
    details: T('Request details', '请求详情', 'Talep ayrıntıları', 'Detalhes do pedido', 'Detalles de la solicitud', 'Détails de la demande'),
    owner: T('Owner', '负责人', 'Sorumlu', 'Responsável', 'Responsable', 'Responsable'),
    unowned: T('Not assigned', '未分配', 'Atanmadı', 'Não atribuído', 'Sin asignar', 'Non attribuée'),
    waiting: T('Waiting', '等待时间', 'Bekleme', 'Em espera', 'En espera', 'En attente'),
    impact: T('Impact', '影响', 'Etki', 'Impacto', 'Impacto', 'Impact'),
    impact_informational: T('Informational', '仅供参考', 'Bilgilendirme', 'Informativo', 'Informativo', 'Informatif'),
    impact_clarification: T('Clarification', '需澄清', 'Açıklama', 'Esclarecimento', 'Aclaración', 'Précision'),
    impact_approval: T('Needs approval', '需批准', 'Onay gerekiyor', 'Requer aprovação', 'Requiere aprobación', 'Approbation requise'),
    impact_blocking: T('Blocking', '阻塞', 'Engelleyici', 'Bloqueante', 'Bloqueante', 'Bloquant'),
    searchLabel: T('Search customer requests', '搜索客户请求', 'Müşteri taleplerinde ara', 'Pesquisar pedidos de clientes', 'Buscar solicitudes de clientes', 'Rechercher des demandes clients'),
    searchPlaceholder: T('Search by request, order or garment', '按请求、订单或服装搜索', 'Talep, sipariş veya ürüne göre ara', 'Pesquisar por pedido, encomenda ou peça', 'Buscar por solicitud, pedido o prenda', 'Rechercher par demande, commande ou vêtement'),
    typeLabel: T('Request type', '请求类型', 'Talep türü', 'Tipo de pedido', 'Tipo de solicitud', 'Type de demande'),
    allTypes: T('All request types', '所有请求类型', 'Tüm talep türleri', 'Todos os tipos de pedido', 'Todos los tipos de solicitud', 'Tous les types de demande'),
    sortLabel: T('Sort requests', '请求排序', 'Talepleri sırala', 'Ordenar pedidos', 'Ordenar solicitudes', 'Trier les demandes'),
    oldestFirst: T('Oldest first', '最早优先', 'En eski önce', 'Mais antigos primeiro', 'Más antiguos primero', 'Plus anciennes d’abord'),
    newestFirst: T('Newest first', '最新优先', 'En yeni önce', 'Mais recentes primeiro', 'Más recientes primero', 'Plus récentes d’abord'),
    updatePending: T('Awaiting brand, Resolved, search and filters appear once the database update is applied.', '应用数据库更新后，将显示“等待品牌”、“已解决”、搜索和筛选。', 'Veritabanı güncellemesi uygulandığında Marka bekleniyor, Çözüldü, arama ve filtreler görünür.', '“A aguardar a marca”, “Resolvido”, a pesquisa e os filtros aparecem quando a atualização da base de dados for aplicada.', '“Esperando a la marca”, “Resuelto”, la búsqueda y los filtros aparecen cuando se aplique la actualización de la base de datos.', '« En attente de la marque », « Résolu », la recherche et les filtres apparaissent une fois la mise à jour de la base de données appliquée.'),
    noMatches: T('No matching requests', '没有匹配的请求', 'Eşleşen talep yok', 'Nenhum pedido corresponde', 'No hay solicitudes coincidentes', 'Aucune demande correspondante'),
    noMatchesNote: T('Try another search or request type.', '请尝试其他搜索词或请求类型。', 'Başka bir arama veya talep türü deneyin.', 'Experimente outra pesquisa ou tipo de pedido.', 'Pruebe otra búsqueda o tipo de solicitud.', 'Essayez une autre recherche ou un autre type de demande.'),
    emptyNeedsReview: T('No requests to review', '没有待审核的请求', 'İncelenecek talep yok', 'Sem pedidos para rever', 'No hay solicitudes para revisar', 'Aucune demande à examiner'),
    emptyNeedsReviewNote: T('New requests will appear here when they need a decision.', '需要决策的新请求将显示在这里。', 'Karar gerektiren yeni talepler burada görünür.', 'Os novos pedidos aparecerão aqui quando precisarem de uma decisão.', 'Las nuevas solicitudes aparecerán aquí cuando necesiten una decisión.', 'Les nouvelles demandes apparaîtront ici lorsqu’une décision sera nécessaire.'),
    emptyOther: T('No requests here', '这里没有请求', 'Burada talep yok', 'Sem pedidos aqui', 'No hay solicitudes aquí', 'Aucune demande ici'),
    emptyOtherNote: T('Requests move here as they progress.', '请求推进后会移到这里。', 'Talepler ilerledikçe buraya taşınır.', 'Os pedidos passam para aqui à medida que avançam.', 'Las solicitudes pasan aquí a medida que avanzan.', 'Les demandes arrivent ici au fil de leur avancement.'),
    request: T('Request', '请求', 'Talep', 'Pedido', 'Solicitud', 'Demande'),
    orderStage: T('Order stage', '订单阶段', 'Sipariş aşaması', 'Fase do pedido', 'Etapa del pedido', 'Étape de la commande'),
    priceImpact: T('Price impact', '价格影响', 'Fiyat etkisi', 'Impacto no preço', 'Impacto en el precio', 'Impact sur le prix'),
    reviewRequest: T('Review request', '审核请求', 'Talebi incele', 'Rever pedido', 'Revisar solicitud', 'Examiner la demande'),
    range: T('{{start}}–{{end}} of {{count}} requests', '第 {{start}}–{{end}} 条，共 {{count}} 条请求', '{{count}} talepten {{start}}–{{end}}', '{{start}}–{{end}} de {{count}} pedidos', '{{start}}–{{end}} de {{count}} solicitudes', '{{start}}–{{end}} sur {{count}} demandes'),
  },
};

const languages = ['en', 'zh-CN', 'tr', 'pt', 'es', 'fr'];

// Keys from earlier versions of the dashboard that are no longer rendered.
const retired = { adminOrders: ['intro'], adminDashboard: ['perfPeriod_one', 'perfPeriod_other', 'perfReceived', 'perfCompleted', 'perfQuoteResponse', 'perfHours', 'perfNoData'] };

// Where the same English wording already exists in another section, reuse that section's
// translations. translateInterfaceLabel() resolves English text to a single key, so two keys
// with the same English but different translations would make labels inconsistent.
const englishSource = JSON.parse(await fs.readFile('src/app/i18n/locales/en.json', 'utf8'));
const existingKeyByText = new Map();
for (const [section, entries] of Object.entries(englishSource)) {
  for (const [key, text] of Object.entries(entries)) {
    if (sections[section]?.[key.replace(/_(one|other)$/, '')] || sections[section]?.[key]) continue;
    if (!existingKeyByText.has(text)) existingKeyByText.set(text, [section, key]);
  }
}
const dictionaries = Object.fromEntries(await Promise.all(languages.map(async (language) =>
  [language, JSON.parse(await fs.readFile(`src/app/i18n/locales/${language}.json`, 'utf8'))])));
for (const entries of Object.values(sections)) {
  for (const values of Object.values(entries)) {
    const match = existingKeyByText.get(values.en);
    if (!match) continue;
    for (const language of languages) {
      const existing = dictionaries[language][match[0]]?.[match[1]];
      if (typeof existing === 'string' && existing.trim()) values[language] = existing;
    }
  }
}

for (const language of languages) {
  const file = `src/app/i18n/locales/${language}.json`;
  const original = await fs.readFile(file, 'utf8');
  const dictionary = JSON.parse(original);
  if (JSON.stringify(dictionary, null, 2) + '\n' !== original.replace(/\r\n/g, '\n')) {
    throw new Error(`${file} is not in the expected 2-space JSON format; refusing to rewrite it.`);
  }
  for (const [section, keys] of Object.entries(retired)) for (const key of keys) delete dictionary[section]?.[key];
  for (const [section, entries] of Object.entries(sections)) {
    dictionary[section] = dictionary[section] ?? {};
    for (const [key, values] of Object.entries(entries)) dictionary[section][key] = values[language];
  }
  const eol = original.includes('\r\n') ? '\r\n' : '\n';
  await fs.writeFile(file, (JSON.stringify(dictionary, null, 2) + '\n').replace(/\n/g, eol));
  console.log(`updated ${file}`);
}
