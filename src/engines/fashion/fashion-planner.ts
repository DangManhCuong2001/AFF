import type {FashionProductKind, LinaShot} from './lina-v2'

export type {FashionProductKind, LinaShot} from './lina-v2'

export type FashionAffiliateConcept = 'fit-hack' | 'ootd-lookbook' | 'fabric-quality' | 'must-have'

export interface FashionAffiliateScene {
  id: 'hero' | 'detail'
  title: string
  durationSec: 8
  shot: LinaShot
  hookHeadline?: string
  spokenNarration: string
  motionDirection: string
  ctaText?: string
}

export interface FashionAffiliateScript {
  productName: string
  productKind: FashionProductKind
  price?: string
  originalPrice?: string
  concept: FashionAffiliateConcept
  hookHeadline: string
  scenes: [FashionAffiliateScene, FashionAffiliateScene]
  ctaText: string
  recommendedMusic: string
}

export interface FashionAffiliatePlannerInput {
  productName: string
  productKind: FashionProductKind
  price?: string
  originalPrice?: string
  verifiedVisibleDetails?: string[]
  concept?: FashionAffiliateConcept
  heroShot?: LinaShot
  detailShot?: LinaShot
  hasDetailImageSupport?: boolean
}

const DEFAULT_SHOTS: Record<FashionProductKind, {hero: LinaShot; detail: LinaShot}> = {
  apparel: {hero: 'full_body_front', detail: 'half_body_front'},
  bag: {hero: 'full_body_front', detail: 'hand_detail'},
  shoes: {hero: 'full_body_front', detail: 'half_body_front'},
  jewelry: {hero: 'full_body_front', detail: 'face_detail'},
  watch: {hero: 'full_body_front', detail: 'hand_detail'},
  eyewear: {hero: 'full_body_front', detail: 'face_detail'},
  hair_accessory: {hero: 'full_body_front', detail: 'face_detail'},
}

const CONCEPT_TEMPLATES: Record<
  FashionProductKind,
  Record<
    FashionAffiliateConcept,
    {
      hook: string
      heroNarration: string
      detailNarration: string
      heroMotion: string
      detailMotion: string
    }
  >
> = {
  apparel: {
    'fit-hack': {
      hook: 'Bí kíp hack dáng thon gọn cho nàng tự tin',
      heroNarration: 'Chiếc đầm chuẩn phom này mặc lên tôn dáng cực kỳ, che khuyết điểm eo và bắp tay siêu khéo.',
      detailNarration: 'Chất vải mềm mát 2 lớp, đường may tỉ mỉ, diện đi làm hay đi cà phê cuối tuần đều xinh.',
      heroMotion: 'Hai bước đi tự nhiên về phía trước, giữ dáng đứng tự tin',
      detailMotion: 'Chuyển nhẹ trọng tâm cơ thể sang một bên, khoe chi tiết đường may và cổ áo',
    },
    'ootd-lookbook': {
      hook: 'Gợi ý outfit thanh lịch nàng nào mặc cũng mê',
      heroNarration: 'Item phối đồ quốc dân tuần này đã về rồi đây, diện lên vừa trẻ trung vừa sang chảnh.',
      detailNarration: 'Cận cảnh chất liệu dày dặn, không nhăn nhúm, form suông dễ phối cùng giày búp bê hoặc cao gót.',
      heroMotion: 'Bước đi thanh thoát về phía ống kính, mắt nhìn thẳng tự nhiên',
      detailMotion: 'Xoay nhẹ thân trên để làm nổi bật form áo và chất liệu vải',
    },
    'fabric-quality': {
      hook: 'Chất vải mát lịm sờ là thích ngay từ lần đầu',
      heroNarration: 'Tìm được em trang phục này ưng ý dã man, phom rũ tự nhiên mà lên dáng cực kỳ bay bổng.',
      detailNarration: 'Từng đường kim mũi chỉ may giấu chỉ sắc sảo, giặt máy thoải mái không lo bai dão.',
      heroMotion: 'Hai bước đi nhẹ nhàng, giữ tà trang phục bay tự nhiên',
      detailMotion: 'Nghiêng nhẹ người khoe độ mềm mại và đường may giấu chỉ',
    },
    'must-have': {
      hook: 'Chiếc outfit nhất định phải có trong tủ đồ',
      heroNarration: 'Nếu đang tìm một set đồ mặc đi đâu cũng đẹp thì đây chính là chân ái của bạn.',
      detailNarration: 'Màu sắc tôn da, thiết kế tinh tế vừa vặn, đang có ưu đãi voucher cực hời.',
      heroMotion: 'Bước đi tự tin về phía trước, biểu cảm tươi tắn',
      detailMotion: 'Đổi góc đứng nhẹ nhàng, hướng sự chú ý vào điểm nhấn trang phục',
    },
  },
  bag: {
    'must-have': {
      hook: 'Chiếc túi đi làm vừa sang vừa đựng cả thế giới',
      heroNarration: 'Một chiếc túi xách phối đồ đi làm hay đi dạo phố đều cực kỳ sang chảnh và tinh tế.',
      detailNarration: 'Chất da mềm mịn, khóa kéo mạ sáng bóng, bên trong chia ngăn rộng rãi để đồ tiện lợi.',
      heroMotion: 'Bước đi tự nhiên mang theo túi, dáng người cân đối',
      detailMotion: 'Nâng nhẹ túi ngang hông khoe khóa kim loại và chất da',
    },
    'fit-hack': {
      hook: 'Nâng tầm outfit chỉ nhờ một chiếc túi xách',
      heroNarration: 'Outfit đơn giản cỡ nào chỉ cần xách thêm chiếc túi này là sang xịn lên ngay tức thì.',
      detailNarration: 'Thiết kế tối giản thời thượng, đường may bo góc tinh xảo không một sợi chỉ thừa.',
      heroMotion: 'Bước tới tự tin, tay cầm túi tự nhiên bên hông',
      detailMotion: 'Giữ túi phía trước, xoay góc nhẹ để làm nổi bật bề mặt da',
    },
    'ootd-lookbook': {
      hook: 'Mẫu túi hot trend được các nàng săn đón nhiều nhất',
      heroNarration: 'Tone màu nhã nhặn cực dễ phối với váy đầm hay áo sơ mi quần tây công sở.',
      detailNarration: 'Dây đeo êm ái có thể điều chỉnh độ dài linh hoạt, chất liệu bền bỉ theo thời gian.',
      heroMotion: 'Sải bước nhẹ nhàng, túi đung đưa nhịp nhàng theo chuyển động',
      detailMotion: 'Xoay nhẹ cổ tay khoe chi tiết móc khóa và đường may',
    },
    'fabric-quality': {
      hook: 'Chất da cao cấp cầm đầm tay vượt mong đợi',
      heroNarration: 'Nhận túi mà bất ngờ vì chất lượng quá xịn xò so với giá thành.',
      detailNarration: 'Chống thấm nước nhẹ, bề mặt da vân nhuyễn chống trầy xước hiệu quả.',
      heroMotion: 'Đi tới phía trước với tư thế thanh lịch',
      detailMotion: 'Cận cảnh chất da và logo kim loại sang trọng',
    },
  },
  shoes: {
    'fit-hack': {
      hook: 'Đôi giày hack chiều cao êm ái đi cả ngày không mỏi',
      heroNarration: 'Đôi giày tôn dáng đỉnh cao giúp kéo dài đôi chân mà bước đi cực kỳ chắc chắn.',
      detailNarration: 'Đế lót đệm êm ái đàn hồi tốt, gót vững chãi, chất da mềm không lo đau gót chân.',
      heroMotion: 'Bước đi tự tin, nhịp chân dứt khoát tôn dáng giày',
      detailMotion: 'Đứng vững, chuyển nhẹ trọng tâm để thấy rõ độ hoàn thiện của đế và mũi giày',
    },
    'ootd-lookbook': {
      hook: 'Đôi giày chuẩn mọi phong cách từ đi làm đến đi tiệc',
      heroNarration: 'Mix cùng quần ống suông hay chân váy chữ A đều tạo nên một tổng thể cuốn hút.',
      detailNarration: 'Mũi giày ôm chân thon gọn, đường keo dán ép nhiệt chắc chắn không lem nhem.',
      heroMotion: 'Sải bước tự nhiên về phía camera',
      detailMotion: 'Nghiêng chân nhẹ để khoe đường viền và mũi giày thanh thoát',
    },
    'fabric-quality': {
      hook: 'Chất liệu cao cấp êm chân ngay từ lần xỏ đầu tiên',
      heroNarration: 'Đi êm như mây, chất da mịn không cọ xát gây phồng rộp.',
      detailNarration: 'Đế cao su chống trơn trượt hiệu quả, từng chi tiết hoàn thiện chỉn chu.',
      heroMotion: 'Bước đi nhịp nhàng, dáng đứng thẳng',
      detailMotion: 'Giữ tư thế, xoay nhẹ góc gót giày để thấy độ dày đế',
    },
    'must-have': {
      hook: 'Đôi giày must-have của mọi cô nàng hiện đại',
      heroNarration: 'Thiết kế kinh điển không bao giờ lỗi mốt, xứng đáng có mặt trong tủ giày.',
      detailNarration: 'Bảng màu dễ mang, size chuẩn chân, bảo hành keo chỉ chu đáo.',
      heroMotion: 'Bước đi tự tin về phía trước',
      detailMotion: 'Đổi góc chân nhẹ nhàng làm nổi bật form dáng',
    },
  },
  jewelry: {
    'must-have': {
      hook: 'Điểm nhấn lấp lánh cho diện mạo thêm rạng rỡ',
      heroNarration: 'Một món trang sức nhỏ nhưng đủ làm bừng sáng cả gương mặt và phong cách của nàng.',
      detailNarration: 'Gia công tinh xảo, mặt đá sáng bóng bắt sáng cực tốt, đeo hàng ngày không lo xỉn màu.',
      heroMotion: 'Đứng thẳng toàn thân, bước nhẹ về trước, ánh nhìn thu hút',
      detailMotion: 'Xoay nhẹ đầu sang một bên để ánh sáng bắt vào chi tiết trang sức',
    },
    'fit-hack': {
      hook: 'Bí quyết giúp xương quai xanh và gương mặt thanh thoát',
      heroNarration: 'Thiết kế dây thanh mảnh giúp cổ trông thon dài và quý phái hơn hẳn.',
      detailNarration: 'Chất liệu an toàn cho da nhạy cảm, chốt cài chắc chắn dễ dàng tháo mở.',
      heroMotion: 'Dáng đứng thanh lịch, bước 2 bước chậm rãi',
      detailMotion: 'Nghiêng đầu nhẹ, biểu cảm dịu dàng làm nổi bật dây chuyền/khuyên tai',
    },
    'ootd-lookbook': {
      hook: 'Món phụ kiện nâng tầm mọi set đồ đi làm, đi chơi',
      heroNarration: 'Dù phối cùng áo thun đơn giản hay váy đầm dạ hội đều cực kỳ hút mắt.',
      detailNarration: 'Độ hoàn thiện cao cấp, đóng gói hộp xinh xắn thích hợp làm quà tặng.',
      heroMotion: 'Bước đi nhẹ nhàng, toát lên vẻ duyên dáng',
      detailMotion: 'Cử động đầu nhẹ để trang sức bắt trọn góc sáng',
    },
    'fabric-quality': {
      hook: 'Độ hoàn thiện sắc sảo đến từng chi tiết nhỏ',
      heroNarration: 'Chất liệu xi mạ cao cấp bền màu, không gây ngứa hay kích ứng da.',
      detailNarration: 'Mặt đá đính chấu tỉ mỉ không sợ rơi rớt, sáng bóng như thật.',
      heroMotion: 'Tiến về phía trước với phong thái tự tin',
      detailMotion: 'Giữ ánh nhìn, chuyển nhẹ góc mặt để khoe độ lấp lánh',
    },
  },
  watch: {
    'must-have': {
      hook: 'Chiếc đồng hồ thanh lịch tôn vinh cổ tay phái đẹp',
      heroNarration: 'Thiết kế mặt số tinh tế, vừa là phụ kiện xem giờ vừa là món trang sức đẳng cấp.',
      detailNarration: 'Mặt kính khoáng trong suốt chống xước, dây đeo êm ái ôm khít cổ tay.',
      heroMotion: 'Bước tới tự nhiên, tay buông thoải mái bên người',
      detailMotion: 'Nâng nhẹ cổ tay ngang ngực để khoe mặt số và dây đeo',
    },
    'fit-hack': {
      hook: 'Cổ tay trông thon gọn và sang trọng hơn tức thì',
      heroNarration: 'Kích thước mặt số vừa vặn với cổ tay phụ nữ Châu Á, đeo lên cực kỳ sáng da.',
      detailNarration: 'Chống nước sinh hoạt tiện lợi khi rửa tay đi mưa, máy Nhật chạy chuẩn xác.',
      heroMotion: 'Sải bước tự tin về phía trước',
      detailMotion: 'Xoay nhẹ cổ tay để ánh sáng lướt qua viền kim loại',
    },
    'ootd-lookbook': {
      hook: 'Phụ kiện không thể thiếu của quý cô thanh lịch',
      heroNarration: 'Dễ dàng kết hợp cùng lắc tay hoặc mặc kèm sơ mi, blazer chuẩn phong cách.',
      detailNarration: 'Chốt khóa bấm tiện lợi, chất thép không gỉ giữ độ bóng sáng lâu dài.',
      heroMotion: 'Bước đi khoan thai, thần thái chuyên nghiệp',
      detailMotion: 'Giữ cổ tay trước ống kính làm nổi bật thiết kế khóa và dây',
    },
    'fabric-quality': {
      hook: 'Độ hoàn thiện tinh xảo trong từng đường nét',
      heroNarration: 'Cầm trên tay cảm giác đầm chắc, vỏ thép hoàn thiện bóng mờ sang trọng.',
      detailNarration: 'Kim số thanh mảnh sắc nét, bảo hành chính hãng an tâm sử dụng.',
      heroMotion: 'Tiến về phía camera với nụ cười tự nhiên',
      detailMotion: 'Cận cảnh mặt số và núm chỉnh giờ sắc sảo',
    },
  },
  eyewear: {
    'fit-hack': {
      hook: 'Chiếc kính hack mặt V-line thon gọn cho mọi khuôn mặt',
      heroNarration: 'Form kính thời thượng che khuyết điểm mặt tròn cực khéo, đeo lên thần thái ngút ngàn.',
      detailNarration: 'Tròng kính chống tia UV400 bảo vệ mắt tối ưu, gọng kính nhẹ êm không tì vết sống mũi.',
      heroMotion: 'Bước đi tự tin, phong thái sang chảnh',
      detailMotion: 'Nghiêng nhẹ mặt sang trái rồi nhìn thẳng khoe form kính',
    },
    'must-have': {
      hook: 'Phụ kiện sống ảo mùa hè không thể thiếu trong túi xách',
      heroNarration: 'Chỉ cần đeo chiếc kính này vào là bức ảnh nào cũng chuẩn phong cách lookbook.',
      detailNarration: 'Bản lề kim loại chắc chắn không bị lỏng lẻo, chống lóa dịu mắt khi đi nắng.',
      heroMotion: 'Bước tới nhẹ nhàng, tự tin',
      detailMotion: 'Xoay góc mặt 45 độ để khoe viền gọng và tròng kính',
    },
    'ootd-lookbook': {
      hook: 'Mẫu kính mắt thời thượng nâng tầm phong cách đường phố',
      heroNarration: 'Thiết kế unisex sành điệu, kết hợp với outfit cá tính hay thanh lịch đều đỉnh.',
      detailNarration: 'Chất liệu gọng nhựa dẻo cao cấp chịu lực tốt, tặng kèm hộp và khăn lau kính cao cấp.',
      heroMotion: 'Sải bước năng động về phía camera',
      detailMotion: 'Nhìn thẳng, xoay đầu nhẹ nhàng khoe góc cạnh gọng kính',
    },
    'fabric-quality': {
      hook: 'Tròng kính quang học sắc nét bảo vệ mắt toàn diện',
      heroNarration: 'Tầm nhìn trong veo dịu mắt dưới trời nắng gắt, chống mỏi mắt hiệu quả.',
      detailNarration: 'Gọng kim loại titan siêu nhẹ, đệm mũi silicon êm ái chống trượt.',
      heroMotion: 'Bước đi thanh lịch về phía trước',
      detailMotion: 'Cận cảnh gọng và tròng kính trong suốt',
    },
  },
  hair_accessory: {
    'must-have': {
      hook: 'Bí kíp tạo kiểu tóc xinh xẻo chuẩn nàng thơ Hàn Quốc',
      heroNarration: 'Chỉ mất 30 giây kẹp lên là mái tóc trông gọn gàng, bồng bềnh và nữ tính hơn hẳn.',
      detailNarration: 'Lò xo đàn hồi mạnh mẽ giữ tóc chắc chắn không tuột, chất liệu nhựa bóng mịn không đau tóc.',
      heroMotion: 'Bước đi nhẹ nhàng, xoay nhẹ người khoe mái tóc',
      detailMotion: 'Nghiêng đầu sang bên làm nổi bật kẹp tóc/băng đô trên tóc',
    },
    'fit-hack': {
      hook: 'Kẹp tóc hack phồng chân tóc cho gương mặt nhỏ gọn',
      heroNarration: 'Mẹo nhỏ giúp mái tóc thưa xẹp trở nên bồng bềnh tự nhiên tức thì.',
      detailNarration: 'Răng kẹp bo tròn êm ái không cào rát da đầu, màu sắc pastel ngọt ngào dễ phối đồ.',
      heroMotion: 'Tiến về phía trước với nụ cười tươi tắn',
      detailMotion: 'Xoay nhẹ đầu để ánh sáng làm nổi bật màu sắc phụ kiện tóc',
    },
    'ootd-lookbook': {
      hook: 'Món phụ kiện tóc hot trend nàng nào cũng nên sở hữu',
      heroNarration: 'Điểm xuyết cho set đồ đi tiệc, đi chơi thêm phần ngọt ngào và cuốn hút.',
      detailNarration: 'Đính đá lấp lánh chắc chắn, sang trọng, không lo rơi rớt khi vận động.',
      heroMotion: 'Bước đi khoan thai, thần thái dịu dàng',
      detailMotion: 'Nghiêng góc mặt khoe độ sáng lấp lánh của phụ kiện tóc',
    },
    'fabric-quality': {
      hook: 'Chất liệu bền đẹp dùng hoài không lo gãy lỏng',
      heroNarration: 'Cầm trên tay thấy rõ độ đầm chắc, bề mặt bóng mượt không tì vết.',
      detailNarration: 'Kẹp chặt cả tóc dày và tóc mỏng, dùng cả ngày êm ái không đau đầu.',
      heroMotion: 'Sải bước tự nhiên về phía camera',
      detailMotion: 'Cận cảnh chi tiết lò xo và bề mặt phủ bóng',
    },
  },
}

export function generateFashionAffiliateScript(input: FashionAffiliatePlannerInput): FashionAffiliateScript {
  const kind = input.productKind || 'apparel'
  const concept = input.concept || 'fit-hack'
  const shots = DEFAULT_SHOTS[kind]
  const template = CONCEPT_TEMPLATES[kind]?.[concept] || CONCEPT_TEMPLATES[kind]?.['fit-hack'] || CONCEPT_TEMPLATES.apparel['fit-hack']

  const hookHeadline = template.hook

  const ctaPricePart = input.price ? ` với giá chỉ ${input.price}đ` : ''
  const ctaText = `Bấm vào giỏ hàng màu vàng góc trái để nhận ưu đãi${ctaPricePart} ngay hôm nay nhé 🛍️`

  const heroNarration = input.verifiedVisibleDetails?.length
    ? `${template.heroNarration} Điểm nhấn là ${input.verifiedVisibleDetails.slice(0, 2).join(', ')} rất tôn dáng.`
    : template.heroNarration

  const detailNarration = input.price
    ? `${template.detailNarration} Giá tham khảo chỉ ${input.price}đ, số lượng có hạn nàng nhanh tay nhé!`
    : template.detailNarration

  const heroShot = input.heroShot || shots.hero
  const detailShot = input.detailShot || (input.hasDetailImageSupport === false ? 'full_body_front' : shots.detail)

  const isFullBodyDetail = detailShot === 'full_body_front' || detailShot === 'full_body_3q_left'
  const detailTitle = isFullBodyDetail
    ? 'Cảnh 2: Khoe Trọn Outfit & Kêu Gọi Chốt Đơn (8s - 16s)'
    : 'Cảnh 2: Chất Liệu & Kêu Gọi Chốt Đơn (8s - 16s)'

  const detailMotion = isFullBodyDetail
    ? 'Chuyển nhẹ trọng tâm cơ thể hoặc đổi dáng đứng tự nhiên, khoe toàn bộ outfit tôn dáng'
    : template.detailMotion

  const scene1: FashionAffiliateScene = {
    id: 'hero',
    title: 'Cảnh 1: Visual Hook & Khoe Dáng (0s - 8s)',
    durationSec: 8,
    shot: heroShot,
    hookHeadline,
    spokenNarration: heroNarration,
    motionDirection: template.heroMotion,
  }

  const scene2: FashionAffiliateScene = {
    id: 'detail',
    title: detailTitle,
    durationSec: 8,
    shot: detailShot,
    spokenNarration: detailNarration,
    motionDirection: detailMotion,
    ctaText,
  }

  return {
    productName: input.productName || 'Sản phẩm thời trang nữ',
    productKind: kind,
    price: input.price,
    originalPrice: input.originalPrice,
    concept,
    hookHeadline,
    scenes: [scene1, scene2],
    ctaText,
    recommendedMusic: '/music/lofi-beat.mp3',
  }
}
