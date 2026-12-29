/** Words of the phone page, kept apart from the app's own so the page stays small. */
const en = {
  language: 'Language', pieces: '{n} pcs', sample: 'Sample', due: 'Due', now: 'Now',
  preparation: 'Preparing', cutting_sewing: 'Cutting and sewing', finishing: 'Finishing', quality_control: 'Quality check',
  ask: 'Will it be ready by {date}?', passed: 'The date has passed. Give a new one.', checking: 'This order is with Ceriga for checking. You can still add photos.',
  onTrack: 'On track', delayed: 'Delayed', addPhotos: 'Add photos',
  why: 'What is the delay?', fabric: 'Fabric is late', trims: 'Trims are late', machine: 'Machine problem', holiday: 'Holiday', sampleChange: 'Changes to the sample', busy: 'Too much work',
  other: 'Or write it, in English if you can', newDate: 'New date', later: '+{n} days', earlier: 'One day earlier', oneLater: 'One day later',
  seen: 'The customer sees this date and reason.', photosSeen: 'The customer sees these photos.', send: 'Send', sending: 'Sending…', cancel: 'Cancel', remove: 'Remove photo', more: 'Add more',
  sentOnTrack: 'Sent. Thank you.', sentDelayed: 'Sent. The new date is {date}.', sentPhotos: 'Photos sent. Thank you.', last: 'Last update', photos: 'Photos sent',
  closed: 'This link is no longer active.', closedText: 'The order may be finished, or the link was turned off. Ask for a new link if you still need it.',
  offline: 'Could not connect. Check your internet and try again.', retry: 'Try again',
  failed: 'That did not save. Try again.', limit: 'Too many updates today. Try again tomorrow.', changed: 'The order changed a moment ago. Check it and send again.', date: 'Choose a later date.', words: 'Give a short reason, without phone numbers, links or your company name.', photo: 'That photo could not be used. Choose up to 6 photos.',
};
export type Words = typeof en;
export const LANGUAGES: Record<string, string> = { en: 'English', 'zh-CN': '中文', tr: 'Türkçe', pt: 'Português', es: 'Español', fr: 'Français' };
export const TEXT: Record<string, Words> = {
  en,
  'zh-CN': {
    language: '语言', pieces: '{n} 件', sample: '样品', due: '交期', now: '当前',
    preparation: '准备中', cutting_sewing: '裁剪和缝制', finishing: '后整理', quality_control: '质检',
    ask: '{date} 前能完成吗？', passed: '交期已过，请给出新日期。', checking: '此订单正由 Ceriga 检查。您仍可添加照片。',
    onTrack: '按时', delayed: '延迟', addPhotos: '添加照片',
    why: '延迟的原因是什么？', fabric: '面料晚到', trims: '辅料晚到', machine: '机器故障', holiday: '放假', sampleChange: '样品有修改', busy: '订单太多',
    other: '或自己填写，尽量用英文', newDate: '新日期', later: '+{n} 天', earlier: '提前一天', oneLater: '推后一天',
    seen: '客户会看到这个日期和原因。', photosSeen: '客户会看到这些照片。', send: '发送', sending: '发送中…', cancel: '取消', remove: '删除照片', more: '继续添加',
    sentOnTrack: '已发送，谢谢。', sentDelayed: '已发送。新日期是 {date}。', sentPhotos: '照片已发送，谢谢。', last: '上次更新', photos: '已发送的照片',
    closed: '此链接已失效。', closedText: '订单可能已完成，或链接已关闭。如仍需要，请索取新链接。',
    offline: '无法连接。请检查网络后重试。', retry: '重试',
    failed: '未能保存，请重试。', limit: '今天更新次数过多，请明天再试。', changed: '订单刚刚有变化。请查看后重新发送。', date: '请选择更晚的日期。', words: '请简短说明原因，不要写电话、链接或公司名称。', photo: '无法使用该照片。最多选择 6 张。',
  },
  tr: {
    language: 'Dil', pieces: '{n} adet', sample: 'Numune', due: 'Teslim', now: 'Şu an',
    preparation: 'Hazırlık', cutting_sewing: 'Kesim ve dikim', finishing: 'Son işlemler', quality_control: 'Kalite kontrol',
    ask: '{date} tarihine kadar hazır olur mu?', passed: 'Tarih geçti. Yeni bir tarih verin.', checking: 'Bu sipariş Ceriga tarafından kontrol ediliyor. Yine de fotoğraf ekleyebilirsiniz.',
    onTrack: 'Zamanında', delayed: 'Gecikecek', addPhotos: 'Fotoğraf ekle',
    why: 'Gecikmenin nedeni ne?', fabric: 'Kumaş gecikti', trims: 'Aksesuar gecikti', machine: 'Makine arızası', holiday: 'Tatil', sampleChange: 'Numunede değişiklik', busy: 'İş yoğunluğu',
    other: 'Ya da yazın, mümkünse İngilizce', newDate: 'Yeni tarih', later: '+{n} gün', earlier: 'Bir gün önce', oneLater: 'Bir gün sonra',
    seen: 'Müşteri bu tarihi ve nedeni görür.', photosSeen: 'Müşteri bu fotoğrafları görür.', send: 'Gönder', sending: 'Gönderiliyor…', cancel: 'Vazgeç', remove: 'Fotoğrafı kaldır', more: 'Daha fazla ekle',
    sentOnTrack: 'Gönderildi. Teşekkürler.', sentDelayed: 'Gönderildi. Yeni tarih {date}.', sentPhotos: 'Fotoğraflar gönderildi. Teşekkürler.', last: 'Son güncelleme', photos: 'Gönderilen fotoğraflar',
    closed: 'Bu bağlantı artık geçerli değil.', closedText: 'Sipariş bitmiş veya bağlantı kapatılmış olabilir. Hâlâ gerekiyorsa yeni bağlantı isteyin.',
    offline: 'Bağlanılamadı. İnternetinizi kontrol edip tekrar deneyin.', retry: 'Tekrar dene',
    failed: 'Kaydedilemedi. Tekrar deneyin.', limit: 'Bugün çok fazla güncelleme yapıldı. Yarın tekrar deneyin.', changed: 'Sipariş az önce değişti. Kontrol edip tekrar gönderin.', date: 'Daha ileri bir tarih seçin.', words: 'Telefon, bağlantı veya firma adı yazmadan kısa bir neden girin.', photo: 'Bu fotoğraf kullanılamadı. En fazla 6 fotoğraf seçin.',
  },
  pt: {
    language: 'Idioma', pieces: '{n} peças', sample: 'Amostra', due: 'Entrega', now: 'Agora',
    preparation: 'Preparação', cutting_sewing: 'Corte e costura', finishing: 'Acabamentos', quality_control: 'Controlo de qualidade',
    ask: 'Fica pronta até {date}?', passed: 'A data já passou. Indique uma nova.', checking: 'Esta encomenda está em verificação na Ceriga. Ainda pode adicionar fotos.',
    onTrack: 'Dentro do prazo', delayed: 'Atrasada', addPhotos: 'Adicionar fotos',
    why: 'Qual é o motivo do atraso?', fabric: 'Tecido atrasado', trims: 'Acessórios atrasados', machine: 'Problema na máquina', holiday: 'Feriado', sampleChange: 'Alterações à amostra', busy: 'Muito trabalho',
    other: 'Ou escreva, em inglês se puder', newDate: 'Nova data', later: '+{n} dias', earlier: 'Um dia antes', oneLater: 'Um dia depois',
    seen: 'O cliente vê esta data e o motivo.', photosSeen: 'O cliente vê estas fotos.', send: 'Enviar', sending: 'A enviar…', cancel: 'Cancelar', remove: 'Remover foto', more: 'Adicionar mais',
    sentOnTrack: 'Enviado. Obrigado.', sentDelayed: 'Enviado. A nova data é {date}.', sentPhotos: 'Fotos enviadas. Obrigado.', last: 'Última atualização', photos: 'Fotos enviadas',
    closed: 'Este link já não está ativo.', closedText: 'A encomenda pode estar concluída ou o link foi desligado. Peça um novo se ainda precisar.',
    offline: 'Sem ligação. Verifique a internet e tente de novo.', retry: 'Tentar de novo',
    failed: 'Não foi guardado. Tente de novo.', limit: 'Demasiadas atualizações hoje. Tente amanhã.', changed: 'A encomenda mudou há instantes. Verifique e envie de novo.', date: 'Escolha uma data posterior.', words: 'Dê um motivo curto, sem telefones, links nem o nome da empresa.', photo: 'Não foi possível usar essa foto. Escolha até 6 fotos.',
  },
  es: {
    language: 'Idioma', pieces: '{n} uds.', sample: 'Muestra', due: 'Entrega', now: 'Ahora',
    preparation: 'Preparación', cutting_sewing: 'Corte y costura', finishing: 'Acabados', quality_control: 'Control de calidad',
    ask: '¿Estará listo para el {date}?', passed: 'La fecha ya pasó. Indica una nueva.', checking: 'Ceriga está revisando este pedido. Aún puedes añadir fotos.',
    onTrack: 'A tiempo', delayed: 'Con retraso', addPhotos: 'Añadir fotos',
    why: '¿Cuál es el motivo?', fabric: 'La tela llega tarde', trims: 'Los avíos llegan tarde', machine: 'Problema con la máquina', holiday: 'Festivo', sampleChange: 'Cambios en la muestra', busy: 'Demasiado trabajo',
    other: 'O escríbelo, en inglés si puedes', newDate: 'Nueva fecha', later: '+{n} días', earlier: 'Un día antes', oneLater: 'Un día después',
    seen: 'El cliente ve esta fecha y el motivo.', photosSeen: 'El cliente ve estas fotos.', send: 'Enviar', sending: 'Enviando…', cancel: 'Cancelar', remove: 'Quitar foto', more: 'Añadir más',
    sentOnTrack: 'Enviado. Gracias.', sentDelayed: 'Enviado. La nueva fecha es {date}.', sentPhotos: 'Fotos enviadas. Gracias.', last: 'Última actualización', photos: 'Fotos enviadas',
    closed: 'Este enlace ya no está activo.', closedText: 'Puede que el pedido haya terminado o que el enlace se haya desactivado. Pide uno nuevo si lo necesitas.',
    offline: 'Sin conexión. Revisa tu internet e inténtalo de nuevo.', retry: 'Reintentar',
    failed: 'No se guardó. Inténtalo de nuevo.', limit: 'Demasiadas actualizaciones hoy. Inténtalo mañana.', changed: 'El pedido acaba de cambiar. Revísalo y vuelve a enviar.', date: 'Elige una fecha posterior.', words: 'Da un motivo breve, sin teléfonos, enlaces ni el nombre de tu empresa.', photo: 'No se pudo usar esa foto. Elige hasta 6 fotos.',
  },
  fr: {
    language: 'Langue', pieces: '{n} pièces', sample: 'Échantillon', due: 'Échéance', now: 'Étape',
    preparation: 'Préparation', cutting_sewing: 'Coupe et couture', finishing: 'Finitions', quality_control: 'Contrôle qualité',
    ask: 'Sera-t-elle prête pour le {date} ?', passed: 'La date est passée. Indiquez-en une nouvelle.', checking: 'Ceriga vérifie cette commande. Vous pouvez encore ajouter des photos.',
    onTrack: 'Dans les temps', delayed: 'En retard', addPhotos: 'Ajouter des photos',
    why: 'Quelle est la raison ?', fabric: 'Tissu en retard', trims: 'Fournitures en retard', machine: 'Panne de machine', holiday: 'Jour férié', sampleChange: 'Échantillon modifié', busy: 'Trop de travail',
    other: 'Ou écrivez-la, en anglais si possible', newDate: 'Nouvelle date', later: '+{n} jours', earlier: 'Un jour plus tôt', oneLater: 'Un jour plus tard',
    seen: 'Le client voit cette date et la raison.', photosSeen: 'Le client voit ces photos.', send: 'Envoyer', sending: 'Envoi…', cancel: 'Annuler', remove: 'Retirer la photo', more: 'En ajouter',
    sentOnTrack: 'Envoyé. Merci.', sentDelayed: 'Envoyé. La nouvelle date est le {date}.', sentPhotos: 'Photos envoyées. Merci.', last: 'Dernière mise à jour', photos: 'Photos envoyées',
    closed: "Ce lien n'est plus actif.", closedText: "La commande est peut-être terminée, ou le lien a été désactivé. Demandez-en un nouveau si besoin.",
    offline: 'Connexion impossible. Vérifiez votre réseau et réessayez.', retry: 'Réessayer',
    failed: "Rien n'a été enregistré. Réessayez.", limit: "Trop de mises à jour aujourd'hui. Réessayez demain.", changed: "La commande vient de changer. Vérifiez-la et renvoyez.", date: 'Choisissez une date plus tardive.', words: "Donnez une raison courte, sans téléphone, lien ni nom d'entreprise.", photo: "Cette photo n'a pas pu être utilisée. Choisissez jusqu'à 6 photos.",
  },
};
/** Sent in English whatever the language of the page, because the customer reads them. */
export const REASONS = { fabric: 'The fabric is arriving late', trims: 'The trims are arriving late', machine: 'A machine needs repair', holiday: 'The factory is closed for a holiday', sampleChange: 'The sample needs changes', busy: 'The production line is full' } as const;

export function pickLanguage(kept: string | null, wanted: readonly string[]): string {
  if (kept && kept in LANGUAGES) return kept;
  for (const item of wanted) { const code = item.toLowerCase().split('-')[0]; if (code === 'zh') return 'zh-CN'; if (code in LANGUAGES) return code; }
  return 'en';
}
