#!/usr/bin/env node
/*
 * Sinh dữ liệu demo tổng hợp cho website và bộ dữ liệu huấn luyện AI.
 * Dữ liệu do nhóm tự soạn, không lấy từ Google Maps hay nguồn không có giấy phép.
 * Chạy: node scripts/generate-demo-data.js
 */
const fs = require('fs');
const path = require('path');

const ROOT = path.join(__dirname, '..', '..', '..');
const API_DATA = path.join(__dirname, '..', 'data');
const AI_DATA = path.join(ROOT, 'ai', 'data');

const places = [
  {
    id: 1, name: 'Hồ Gươm', tags: ['di-tich', 'pho-co', 'check-in', 'ngoai-troi'],
    address: 'Đinh Tiên Hoàng, Hoàn Kiếm, Hà Nội', lat: 21.0285, lng: 105.8524,
    highlight: 'mặt hồ xanh và con đường đi bộ thoáng đãng',
    drawback: 'cuối tuần rất đông người',
    description: 'Hồ Gươm nằm giữa trung tâm Hà Nội, gắn với truyền thuyết trả gươm của vua Lê Lợi. Du khách có thể đi bộ quanh hồ, ngắm Tháp Rùa, cầu Thê Húc và tham quan đền Ngọc Sơn. Khu vực này thuận tiện kết hợp ăn uống, mua sắm và chụp ảnh.',
  },
  {
    id: 2, name: 'Đền Ngọc Sơn', tags: ['tam-linh', 'di-tich', 'kien-truc', 'pho-co'],
    address: 'Đinh Tiên Hoàng, Hoàn Kiếm, Hà Nội', lat: 21.0307, lng: 105.8524,
    highlight: 'kiến trúc cổ nằm trên đảo giữa hồ',
    drawback: 'lối vào khá hẹp khi đông khách',
    description: 'Đền Ngọc Sơn là điểm tâm linh nổi tiếng trên đảo Ngọc của Hồ Gươm. Du khách đi qua cầu Thê Húc sơn đỏ để vào đền, chiêm bái và tìm hiểu kiến trúc truyền thống. Không gian yên tĩnh hơn phố phường xung quanh.',
  },
  {
    id: 3, name: 'Phố cổ Hà Nội', tags: ['pho-co', 'check-in', 'mua-sam', 'am-thuc', 'kien-truc'],
    address: 'Hoàn Kiếm, Hà Nội', lat: 21.0340, lng: 105.8500,
    highlight: 'những con phố nhỏ với nhà cổ và hàng quán đa dạng',
    drawback: 'giao thông khá lộn xộn',
    description: 'Phố cổ Hà Nội gồm nhiều tuyến phố buôn bán lâu đời quanh Hàng Ngang, Hàng Đào, Mã Mây. Nơi đây có kiến trúc nhà ống đặc trưng, quán ăn đường phố, cà phê và cửa hàng thủ công. Đây là khu vực phù hợp để đi bộ khám phá văn hóa địa phương.',
  },
  {
    id: 4, name: 'Văn Miếu - Quốc Tử Giám', tags: ['di-tich', 'kien-truc', 'tam-linh'],
    address: '58 Quốc Tử Giám, Đống Đa, Hà Nội', lat: 21.0273, lng: 105.8355,
    highlight: 'không gian học đường cổ và các bia tiến sĩ',
    drawback: 'mùa thi thường có nhiều đoàn học sinh',
    description: 'Văn Miếu - Quốc Tử Giám là trường đại học đầu tiên của Việt Nam, thờ Khổng Tử và các bậc hiền tài. Khu di tích có cổng tam quan, sân rộng, bia tiến sĩ và kiến trúc gỗ truyền thống. Đây là điểm tham quan văn hóa lịch sử nổi bật của Hà Nội.',
  },
  {
    id: 5, name: 'Hoàng thành Thăng Long', tags: ['di-tich', 'kien-truc', 'gia-dinh'],
    address: '19C Hoàng Diệu, Ba Đình, Hà Nội', lat: 21.0353, lng: 105.8404,
    highlight: 'các lớp di tích khảo cổ và không gian rộng',
    drawback: 'một số khu vực thiếu bảng hướng dẫn chi tiết',
    description: 'Hoàng thành Thăng Long là di sản văn hóa thế giới với dấu tích cung điện qua nhiều triều đại. Du khách có thể xem nền điện, hiện vật khảo cổ và khu trưng bày ngoài trời. Không gian phù hợp cho gia đình tìm hiểu lịch sử.',
  },
  {
    id: 6, name: 'Lăng Chủ tịch Hồ Chí Minh', tags: ['di-tich', 'tam-linh', 'kien-truc'],
    address: 'Hùng Vương, Ba Đình, Hà Nội', lat: 21.0368, lng: 105.8347,
    highlight: 'không gian trang nghiêm và quảng trường rộng',
    drawback: 'cần xếp hàng và tuân thủ quy định trang phục',
    description: 'Lăng Chủ tịch Hồ Chí Minh nằm cạnh Quảng trường Ba Đình, là nơi viếng thăm trang nghiêm. Khu vực gồm lăng, nhà sàn, ao cá và bảo tàng liên quan. Du khách nên đến sớm, ăn mặc lịch sự và giữ trật tự.',
  },
  {
    id: 7, name: 'Chùa Một Cột', tags: ['tam-linh', 'di-tich', 'kien-truc'],
    address: 'Chùa Một Cột, Ba Đình, Hà Nội', lat: 21.0358, lng: 105.8336,
    highlight: 'kiến trúc ngôi chùa nhỏ đặt trên cột đá',
    drawback: 'diện tích tham quan khá nhỏ',
    description: 'Chùa Một Cột có kiến trúc độc đáo hình bông sen nở trên cột đá giữa hồ. Ngôi chùa là biểu tượng văn hóa tâm linh của Hà Nội, phù hợp tham quan ngắn và tìm hiểu kiến trúc cổ. Không gian xung quanh có nhiều cây xanh.',
  },
  {
    id: 8, name: 'Nhà tù Hỏa Lò', tags: ['di-tich', 'kien-truc', 'bao-tang'],
    address: '1 Hỏa Lò, Hoàn Kiếm, Hà Nội', lat: 21.0253, lng: 105.8465,
    highlight: 'hiện vật lịch sử và không gian giam giữ được phục dựng',
    drawback: 'nội dung khá nặng nề với trẻ nhỏ',
    description: 'Nhà tù Hỏa Lò là di tích lịch sử từ thời Pháp thuộc, hiện là điểm tham quan và giáo dục truyền thống. Du khách xem phòng giam, hiện vật, tư liệu và nghe thuyết minh về các giai đoạn lịch sử. Đây là điểm phù hợp với người quan tâm lịch sử.',
  },
  {
    id: 9, name: 'Bảo tàng Dân tộc học Việt Nam', tags: ['bao-tang', 'gia-dinh', 'kien-truc'],
    address: 'Nguyễn Văn Huyên, Cầu Giấy, Hà Nội', lat: 21.0404, lng: 105.7987,
    highlight: 'nhà sàn, nhà rông và khu trưng bày ngoài trời',
    drawback: 'đường đi trong vườn hơi xa',
    description: 'Bảo tàng Dân tộc học Việt Nam trưng bày văn hóa của các dân tộc, có khu nhà truyền thống ngoài trời và nhiều hoạt động cho trẻ em. Không gian rộng, nhiều cây xanh, phù hợp cho gia đình. Đây là bảo tàng được du khách trong và ngoài nước yêu thích.',
  },
  {
    id: 10, name: 'Bảo tàng Lịch sử Quốc gia', tags: ['bao-tang', 'di-tich', 'kien-truc'],
    address: '1 Tràng Tiền, Hoàn Kiếm, Hà Nội', lat: 21.0245, lng: 105.8577,
    highlight: 'bộ sưu tập hiện vật từ nhiều thời kỳ lịch sử',
    drawback: 'một số phòng trưng bày khá ít chỗ ngồi',
    description: 'Bảo tàng Lịch sử Quốc gia lưu giữ hiện vật về lịch sử Việt Nam từ thời tiền sử đến hiện đại. Tòa nhà mang kiến trúc Đông Dương, nằm gần Nhà hát Lớn và Hồ Gươm. Du khách có thể dành vài giờ để xem các bộ sưu tập.',
  },
  {
    id: 11, name: 'Bảo tàng Mỹ thuật Việt Nam', tags: ['bao-tang', 'nghe-thuat', 'kien-truc'],
    address: '66 Nguyễn Thái Học, Ba Đình, Hà Nội', lat: 21.0307, lng: 105.8373,
    highlight: 'tác phẩm hội họa và điêu khắc Việt Nam',
    drawback: 'không gian yên tĩnh nên không phù hợp trẻ hiếu động',
    description: 'Bảo tàng Mỹ thuật Việt Nam trưng bày tranh, tượng và tác phẩm mỹ thuật qua nhiều giai đoạn. Tòa nhà cổ có kiến trúc đẹp, nhiều phòng trưng bày theo chủ đề. Đây là điểm phù hợp với người yêu nghệ thuật và kiến trúc.',
  },
  {
    id: 12, name: 'Bảo tàng Phụ nữ Việt Nam', tags: ['bao-tang', 'gia-dinh'],
    address: '36 Lý Thường Kiệt, Hoàn Kiếm, Hà Nội', lat: 21.0233, lng: 105.8496,
    highlight: 'các câu chuyện về phụ nữ và trang phục truyền thống',
    drawback: 'thang máy đôi khi phải chờ',
    description: 'Bảo tàng Phụ nữ Việt Nam giới thiệu vai trò của phụ nữ trong gia đình, lao động và lịch sử. Các phòng trưng bày có nhiều hiện vật, hình ảnh và hoạt động tương tác. Bảo tàng phù hợp cho gia đình và học sinh.',
  },
  {
    id: 13, name: 'Phủ Tây Hồ', tags: ['tam-linh', 'pho-co', 'kien-truc'],
    address: 'Đặng Thai Mai, Tây Hồ, Hà Nội', lat: 21.0690, lng: 105.8195,
    highlight: 'không gian tâm linh ven hồ và kiến trúc đình chùa',
    drawback: 'ngày lễ thường rất đông',
    description: 'Phủ Tây Hồ thờ Liễu Hạnh, là điểm tâm linh quen thuộc bên bờ Hồ Tây. Kiến trúc phủ có cổng nghi môn, sân rộng và nhiều gian thờ. Du khách có thể kết hợp tham quan Hồ Tây và thưởng thức ẩm thực ven hồ.',
  },
  {
    id: 14, name: 'Chùa Trấn Quốc', tags: ['tam-linh', 'di-tich', 'ngoai-troi', 'kien-truc'],
    address: 'Thanh Niên, Tây Hồ, Hà Nội', lat: 21.0479, lng: 105.8368,
    highlight: 'ngôi chùa cổ trên bán đảo nhỏ ven Hồ Tây',
    drawback: 'bãi đỗ xe hạn chế vào dịp lễ',
    description: 'Chùa Trấn Quốc là ngôi chùa cổ nằm trên bán đảo Thanh Niên, bên Hồ Tây. Không gian chùa có cây bồ đề, tháp và nhiều gian thờ, phù hợp chiêm bái và ngắm cảnh. Đây là điểm tâm linh nổi tiếng của Hà Nội.',
  },
  {
    id: 15, name: 'Chùa Hương', tags: ['tam-linh', 'thien-nhien', 'ngoai-troi'],
    address: 'Hương Sơn, Mỹ Đức, Hà Nội', lat: 20.6167, lng: 105.7500,
    highlight: 'cảnh núi đá, suối và các đền chùa trên hành trình',
    drawback: 'đi bộ và đi thuyền khá lâu',
    description: 'Chùa Hương là quần thể tâm linh nằm trong vùng núi Hương Sơn, nổi tiếng với lễ hội đầu xuân. Du khách đi thuyền dọc suối Yến, leo núi và tham quan động Hương Tích. Chuyến đi phù hợp với người thích thiên nhiên và vận động.',
  },
  {
    id: 16, name: 'Hồ Tây', tags: ['thien-nhien', 'ngoai-troi', 'check-in', 'ca-phe'],
    address: 'Tây Hồ, Hà Nội', lat: 21.0580, lng: 105.8230,
    highlight: 'mặt hồ rộng, hoàng hôn đẹp và nhiều quán ven hồ',
    drawback: 'giờ cao điểm ven hồ hay tắc đường',
    description: 'Hồ Tây là hồ lớn nhất Hà Nội, có đường ven hồ thích hợp đạp xe, đi dạo và ngắm hoàng hôn. Xung quanh hồ có nhiều quán cà phê, nhà hàng và điểm check-in. Đây là không gian ngoài trời được cả người địa phương và du khách yêu thích.',
  },
  {
    id: 17, name: 'Công viên Thống Nhất', tags: ['gia-dinh', 'ngoai-troi', 'thien-nhien'],
    address: 'Trần Nhân Tông, Hai Bà Trưng, Hà Nội', lat: 21.0128, lng: 105.8453,
    highlight: 'nhiều cây xanh, hồ và sân chơi cho trẻ em',
    drawback: 'một số thiết bị vui chơi đã cũ',
    description: 'Công viên Thống Nhất là không gian xanh rộng ở trung tâm Hà Nội, có hồ, đường dạo và khu vui chơi. Đây là nơi phù hợp cho gia đình đi dạo, tập thể dục và cho trẻ em chơi cuối tuần. Không khí trong công viên khá mát mẻ.',
  },
  {
    id: 18, name: 'Công viên Bách Thảo', tags: ['thien-nhien', 'gia-dinh', 'ngoai-troi'],
    address: 'Hoàng Hoa Thám, Ba Đình, Hà Nội', lat: 21.0300, lng: 105.8320,
    highlight: 'nhiều cây cổ thụ và không gian yên tĩnh',
    drawback: 'ít quán ăn trong công viên',
    description: 'Công viên Bách Thảo có nhiều cây cổ thụ, hồ nhỏ và đường đi rợp bóng mát. Đây là địa điểm phù hợp để đi bộ, chụp ảnh và tìm hiểu các loài cây. Không gian yên tĩnh, thích hợp cho gia đình và người thích thiên nhiên.',
  },
  {
    id: 19, name: 'Vườn quốc gia Ba Vì', tags: ['thien-nhien', 'ngoai-troi', 'gia-dinh'],
    address: 'Ba Vì, Hà Nội', lat: 21.1000, lng: 105.3667,
    highlight: 'rừng núi, thác nước và khí hậu mát mẻ',
    drawback: 'đường lên núi khá dốc',
    description: 'Vườn quốc gia Ba Vì có cảnh quan núi rừng, thác nước và nhiều tuyến đi bộ. Du khách có thể cắm trại, ngắm cảnh và tham quan các khu di tích. Đây là điểm du lịch sinh thái phù hợp cho chuyến đi cuối tuần.',
  },
  {
    id: 20, name: 'Làng gốm Bát Tràng', tags: ['lang-nghe', 'mua-sam', 'gia-dinh', 'kien-truc'],
    address: 'Bát Tràng, Gia Lâm, Hà Nội', lat: 20.9811, lng: 105.9136,
    highlight: 'xem nghệ nhân làm gốm và tự tay nặn sản phẩm',
    drawback: 'khu chợ gốm khá nóng vào buổi trưa',
    description: 'Làng gốm Bát Tràng nổi tiếng với sản phẩm gốm sứ truyền thống. Du khách có thể tham quan lò nung, xem nghệ nhân tạo hình và mua đồ gốm làm quà. Đây là điểm du lịch làng nghề phù hợp cho gia đình.',
  },
  {
    id: 21, name: 'Làng lụa Vạn Phúc', tags: ['lang-nghe', 'mua-sam', 'kien-truc'],
    address: 'Vạn Phúc, Hà Đông, Hà Nội', lat: 20.9735, lng: 105.7770,
    highlight: 'tơ lụa nhiều màu và các cửa hàng truyền thống',
    drawback: 'giá một số sản phẩm cao',
    description: 'Làng lụa Vạn Phúc có nghề dệt lụa lâu đời, du khách tham quan xưởng dệt và mua khăn, áo, vải lụa. Không gian làng nghề còn giữ nhiều nét kiến trúc cũ. Đây là điểm mua sắm thủ công phù hợp với người yêu thời trang truyền thống.',
  },
  {
    id: 22, name: 'Làng nghề quạt Chàng Sơn', tags: ['lang-nghe', 'mua-sam', 'kien-truc'],
    address: 'Chàng Sơn, Thạch Thất, Hà Nội', lat: 21.0360, lng: 105.5610,
    highlight: 'những chiếc quạt giấy thủ công nhiều hoa văn',
    drawback: 'khó tìm cửa hàng mở cửa ngoài giờ hành chính',
    description: 'Làng nghề quạt Chàng Sơn làm quạt giấy truyền thống với nhiều công đoạn thủ công. Du khách có thể xem quy trình làm quạt, chọn quà lưu niệm và tìm hiểu văn hóa làng nghề. Đây là điểm tham quan nhỏ nhưng thú vị.',
  },
  {
    id: 23, name: 'Chợ Đồng Xuân', tags: ['mua-sam', 'am-thuc', 'pho-co'],
    address: 'Đồng Xuân, Hoàn Kiếm, Hà Nội', lat: 21.0382, lng: 105.8496,
    highlight: 'hàng hóa đa dạng và quán ăn bình dân',
    drawback: 'lối đi chật và khá nóng',
    description: 'Chợ Đồng Xuân là khu chợ lớn trong phố cổ, bán quần áo, đồ gia dụng, thực phẩm và nhiều món ăn. Du khách có thể kết hợp mua sắm và ăn uống trong chợ. Đây là điểm trải nghiệm nhịp sống địa phương.',
  },
  {
    id: 24, name: 'Chợ Hôm', tags: ['mua-sam', 'am-thuc'],
    address: 'Phố Huế, Hai Bà Trưng, Hà Nội', lat: 21.0147, lng: 105.8508,
    highlight: 'thực phẩm tươi và các món ăn sáng',
    drawback: 'chỗ để xe hạn chế',
    description: 'Chợ Hôm là khu chợ truyền thống bán thực phẩm, quần áo và đồ gia dụng. Buổi sáng chợ có nhiều món ăn như bún, phở, bánh cuốn. Đây là địa điểm phù hợp để tìm hiểu ẩm thực và sinh hoạt hàng ngày của người Hà Nội.',
  },
  {
    id: 25, name: 'Phố ẩm thực Tống Duy Tân', tags: ['am-thuc', 'pho-co'],
    address: 'Tống Duy Tân, Hoàn Kiếm, Hà Nội', lat: 21.0290, lng: 105.8457,
    highlight: 'nhiều quán bún, phở, nem và đồ uống',
    drawback: 'buổi tối đông và ồn',
    description: 'Phố ẩm thực Tống Duy Tân tập trung nhiều quán ăn Việt Nam, phù hợp để thưởng thức bữa tối. Các món nổi bật gồm bún chả, phở, nem cuốn và trà chanh. Không gian phố nhỏ nhưng nhộn nhịp, gần Hồ Gươm.',
  },
  {
    id: 26, name: 'Bún chả Hàng Mành', tags: ['am-thuc', 'pho-co'],
    address: 'Hàng Mành, Hoàn Kiếm, Hà Nội', lat: 21.0300, lng: 105.8495,
    highlight: 'thịt nướng thơm và nước chấm đậm đà',
    drawback: 'phải xếp hàng vào giờ trưa',
    description: 'Quán bún chả Hàng Mành phục vụ món bún chả Hà Nội với thịt nướng than hoa và rau sống. Quán nằm trong phố cổ, phù hợp cho bữa trưa nhanh. Đây là địa điểm ẩm thực được nhiều người địa phương lựa chọn.',
  },
  {
    id: 27, name: 'Cà phê đường tàu', tags: ['ca-phe', 'check-in', 'pho-co'],
    address: 'Phùng Hưng, Hoàn Kiếm, Hà Nội', lat: 21.0280, lng: 105.8450,
    highlight: 'góc chụp ảnh độc đáo bên đường ray',
    drawback: 'cần chú ý an toàn khi tàu đi qua',
    description: 'Khu cà phê đường tàu nằm dọc tuyến đường sắt cũ, có nhiều quán nhỏ trang trí bắt mắt. Du khách có thể uống cà phê và chụp ảnh, nhưng phải tuân thủ quy định an toàn. Đây là điểm check-in quen thuộc của giới trẻ.',
  },
  {
    id: 28, name: 'Cà phê ven Hồ Tây', tags: ['ca-phe', 'ngoai-troi', 'check-in'],
    address: 'Ven Hồ Tây, Tây Hồ, Hà Nội', lat: 21.0600, lng: 105.8200,
    highlight: 'view hồ rộng và hoàng hôn đẹp',
    drawback: 'giá đồ uống cao hơn mặt bằng chung',
    description: 'Các quán cà phê ven Hồ Tây có không gian mở, phù hợp ngắm cảnh và làm việc. Buổi chiều là thời điểm đẹp để ngắm hoàng hôn trên hồ. Đây là điểm hẹn cà phê ngoài trời được yêu thích.',
  },
  {
    id: 29, name: 'Nhà hát Lớn Hà Nội', tags: ['nghe-thuat', 'kien-truc', 'check-in'],
    address: '1 Tràng Tiền, Hoàn Kiếm, Hà Nội', lat: 21.0245, lng: 105.8575,
    highlight: 'kiến trúc Pháp cổ và các chương trình biểu diễn',
    drawback: 'giá vé một số buổi diễn khá cao',
    description: 'Nhà hát Lớn Hà Nội là công trình kiến trúc Pháp nổi bật, tổ chức hòa nhạc, kịch và biểu diễn nghệ thuật. Du khách có thể chụp ảnh bên ngoài hoặc mua vé xem chương trình. Đây là điểm văn hóa quan trọng của thành phố.',
  },
  {
    id: 30, name: 'Nhà hát Múa rối nước Thăng Long', tags: ['nghe-thuat', 'gia-dinh'],
    address: '57B Đinh Tiên Hoàng, Hoàn Kiếm, Hà Nội', lat: 21.0295, lng: 105.8530,
    highlight: 'tiết mục múa rối nước phù hợp trẻ em',
    drawback: 'phòng khán giả hơi nhỏ',
    description: 'Nhà hát Múa rối nước Thăng Long biểu diễn loại hình nghệ thuật truyền thống trên mặt nước. Các tiết mục ngắn, vui và dễ hiểu, phù hợp cho gia đình có trẻ nhỏ. Đây là hoạt động nghệ thuật gần Hồ Gươm.',
  },
  {
    id: 31, name: 'Trung tâm nghệ thuật VCCA', tags: ['nghe-thuat', 'kien-truc'],
    address: 'Royal City, Thanh Xuân, Hà Nội', lat: 21.0000, lng: 105.8150,
    highlight: 'phòng tranh và sắp đặt nghệ thuật đương đại',
    drawback: 'vị trí trong trung tâm thương mại nên hơi khó tìm',
    description: 'Trung tâm nghệ thuật VCCA tổ chức triển lãm hội họa, điêu khắc và nghệ thuật đương đại. Không gian trưng bày rộng, có nhiều chương trình miễn phí. Đây là điểm phù hợp với người yêu nghệ thuật và sinh viên.',
  },
  {
    id: 32, name: 'Phố đi bộ Hàng Đào - Đồng Xuân', tags: ['pho-co', 'check-in', 'mua-sam', 'am-thuc'],
    address: 'Hàng Đào, Hoàn Kiếm, Hà Nội', lat: 21.0350, lng: 105.8490,
    highlight: 'đi bộ trong phố cổ và chợ đêm cuối tuần',
    drawback: 'cuối tuần rất đông',
    description: 'Tuyến phố đi bộ Hàng Đào - Đồng Xuân mở vào cuối tuần, có nhiều hoạt động văn hóa, mua sắm và ẩm thực. Du khách có thể đi bộ từ Hồ Gươm qua phố cổ. Đây là không gian phù hợp để trải nghiệm nhịp sống Hà Nội về đêm.',
  },
  {
    id: 33, name: 'Cầu Long Biên', tags: ['di-tich', 'kien-truc', 'check-in', 'ngoai-troi'],
    address: 'Long Biên, Hà Nội', lat: 21.0430, lng: 105.8600,
    highlight: 'cầu sắt cổ và khung cảnh sông Hồng',
    drawback: 'lối đi bộ chưa thuận tiện',
    description: 'Cầu Long Biên là cây cầu sắt lịch sử bắc qua sông Hồng, mang kiến trúc thời Pháp thuộc. Du khách có thể đi bộ hoặc đạp xe để ngắm cảnh, chụp ảnh. Đây là điểm check-in mang dấu ấn lịch sử của Hà Nội.',
  },
  {
    id: 34, name: 'Cầu Nhật Tân', tags: ['check-in', 'kien-truc', 'ngoai-troi'],
    address: 'Nhật Tân, Tây Hồ, Hà Nội', lat: 21.0900, lng: 105.8250,
    highlight: 'cầu dây văng lớn và ánh đèn buổi tối',
    drawback: 'khó dừng xe để chụp ảnh',
    description: 'Cầu Nhật Tân là cây cầu dây văng hiện đại bắc qua sông Hồng, nối trung tâm với sân bay Nội Bài. Buổi tối cầu lên đèn đẹp, thu hút người chụp ảnh. Đây là điểm ngắm cảnh và check-in ngoài trời.',
  },
  {
    id: 35, name: 'Thủy cung Times City', tags: ['gia-dinh', 'ngoai-troi'],
    address: 'Times City, Hai Bà Trưng, Hà Nội', lat: 20.9940, lng: 105.8670,
    highlight: 'đường hầm cá và khu vui chơi trong nhà',
    drawback: 'giá vé khá cao vào cuối tuần',
    description: 'Thủy cung Times City có nhiều loài cá, khu trưng bày sinh vật biển và hoạt động vui chơi cho trẻ em. Không gian trong nhà thuận tiện cho những ngày mưa. Đây là điểm phù hợp cho gia đình có trẻ nhỏ.',
  },
  {
    id: 36, name: 'Khu vui chơi VinKE Times City', tags: ['gia-dinh', 'ngoai-troi'],
    address: 'Times City, Hai Bà Trưng, Hà Nội', lat: 20.9942, lng: 105.8672,
    highlight: 'trò chơi vận động và khu hướng nghiệp cho trẻ',
    drawback: 'cuối tuần phải chờ một số trò',
    description: 'VinKE Times City là khu vui chơi trong nhà dành cho trẻ em với nhiều trò vận động và khu hướng nghiệp. Không gian an toàn, có nhân viên hướng dẫn. Đây là lựa chọn phù hợp cho gia đình vào cuối tuần.',
  },
  {
    id: 37, name: 'Phố sách Hà Nội', tags: ['check-in', 'pho-co', 'gia-dinh'],
    address: '19 Tháng 12, Hoàn Kiếm, Hà Nội', lat: 21.0250, lng: 105.8440,
    highlight: 'các gian hàng sách và không gian đi bộ yên tĩnh',
    drawback: 'diện tích nhỏ, dễ hết chỗ ngồi đọc',
    description: 'Phố sách Hà Nội có nhiều gian hàng sách, khu đọc và quán cà phê nhỏ. Không gian đi bộ sạch sẽ, phù hợp cho gia đình và người yêu sách. Đây là điểm thư giãn gần khu phố cổ.',
  },
  {
    id: 38, name: 'Phố đêm Tạ Hiện', tags: ['ve-dem', 'am-thuc', 'check-in', 'pho-co'],
    address: 'Tạ Hiện, Hoàn Kiếm, Hà Nội', lat: 21.0348, lng: 105.8520,
    highlight: 'không khí nhộn nhịp và nhiều quán bia, đồ ăn đêm',
    drawback: 'rất ồn vào cuối tuần',
    description: 'Phố Tạ Hiện nổi tiếng với các quán bia, đồ nướng và không khí về đêm. Con phố nhỏ đông người, phù hợp với nhóm bạn trẻ muốn trải nghiệm nightlife Hà Nội. Du khách nên đi bộ và giữ đồ cẩn thận.',
  },
  {
    id: 39, name: 'Bar rooftop Hồ Tây', tags: ['ve-dem', 'check-in', 'ca-phe'],
    address: 'Ven Hồ Tây, Tây Hồ, Hà Nội', lat: 21.0620, lng: 105.8220,
    highlight: 'view hồ về đêm và không gian sân thượng',
    drawback: 'giá đồ uống cao',
    description: 'Các bar rooftop ven Hồ Tây có không gian mở, nhìn ra hồ và thành phố về đêm. Đây là điểm hẹn phù hợp cho nhóm bạn hoặc cặp đôi. Du khách nên đặt bàn trước vào cuối tuần.',
  },
  {
    id: 40, name: 'Chợ đêm Đồng Xuân', tags: ['ve-dem', 'mua-sam', 'am-thuc'],
    address: 'Đồng Xuân, Hoàn Kiếm, Hà Nội', lat: 21.0380, lng: 105.8495,
    highlight: 'mua sắm quần áo, quà lưu niệm và ăn vặt',
    drawback: 'giá cần mặc cả và lối đi chật',
    description: 'Chợ đêm Đồng Xuân hoạt động vào buổi tối, bán quần áo, đồ lưu niệm và nhiều món ăn vặt. Khu chợ nằm trong phố cổ, thuận tiện kết hợp đi dạo. Đây là điểm mua sắm về đêm quen thuộc của du khách.',
  },
  {
    id: 41, name: 'Làng hoa Tây Tựu', tags: ['thien-nhien', 'lang-nghe', 'ngoai-troi'],
    address: 'Tây Tựu, Bắc Từ Liêm, Hà Nội', lat: 21.0700, lng: 105.7400,
    highlight: 'cánh đồng hoa và không khí làng quê',
    drawback: 'đường vào nhỏ, khó đi ô tô lớn',
    description: 'Làng hoa Tây Tựu trồng nhiều loại hoa phục vụ Hà Nội, đẹp nhất vào dịp gần Tết. Du khách có thể đi dạo, chụp ảnh và tìm hiểu nghề trồng hoa. Đây là điểm tham quan ngoài trời phù hợp cho chuyến đi ngắn.',
  },
  {
    id: 42, name: 'Vườn hoa Hàng Đậu', tags: ['ngoai-troi', 'check-in', 'gia-dinh'],
    address: 'Hàng Đậu, Ba Đình, Hà Nội', lat: 21.0405, lng: 105.8475,
    highlight: 'không gian xanh và tượng đài ở trung tâm',
    drawback: 'diện tích nhỏ, ít bóng mát buổi trưa',
    description: 'Vườn hoa Hàng Đậu là không gian công cộng nhỏ gần phố cổ, có tượng đài và nhiều cây xanh. Đây là nơi người dân đi dạo, tập thể dục và trẻ em chơi. Điểm này phù hợp dừng chân ngắn khi khám phá khu vực.',
  },
  {
    id: 43, name: 'Bãi đá sông Hồng', tags: ['check-in', 'ngoai-troi', 'nghe-thuat'],
    address: 'Bãi giữa sông Hồng, Hà Nội', lat: 21.0500, lng: 105.8500,
    highlight: 'không gian rộng và các bức vẽ ngoài trời',
    drawback: 'mùa mưa có thể ngập và không an toàn',
    description: 'Bãi đá sông Hồng là khu đất bồi giữa sông, có nhiều bức vẽ và không gian chụp ảnh. Du khách cần đi theo nhóm và kiểm tra mực nước trước khi đến. Đây là điểm ngoài trời mang tính khám phá.',
  },
  {
    id: 44, name: 'Quảng trường Ba Đình', tags: ['di-tich', 'check-in', 'ngoai-troi'],
    address: 'Ba Đình, Hà Nội', lat: 21.0365, lng: 105.8340,
    highlight: 'quảng trường rộng và không gian trang nghiêm',
    drawback: 'ít bóng mát vào buổi trưa',
    description: 'Quảng trường Ba Đình là không gian chính trị - lịch sử quan trọng, nơi diễn ra nhiều sự kiện lớn. Du khách có thể tham quan, chụp ảnh và kết hợp viếng lăng. Khu vực có quy định trang phục và trật tự.',
  },
];

// Giá demo tổng hợp (VNĐ); null nghĩa là chưa có thông tin giá.
const pricesByPlaceId = {
  1: [0, 0],
  2: [0, 0],
  3: [0, 0],
  4: [30000, 30000],
  5: [30000, 60000],
  6: [0, 0],
  7: [0, 0],
  8: [30000, 50000],
  9: [40000, 40000],
  10: [40000, 60000],
  11: [30000, 50000],
  12: [30000, 30000],
  13: [0, 0],
  14: [0, 0],
  15: [50000, 120000],
  16: [0, 0],
  17: [0, 0],
  18: [10000, 10000],
  19: [60000, 100000],
  20: [50000, 150000],
  21: [0, 0],
  22: [0, 0],
  23: [0, 0],
  24: [0, 0],
  25: [50000, 150000],
  26: [30000, 60000],
  27: [25000, 60000],
  28: [30000, 80000],
  29: [100000, 300000],
  30: [60000, 150000],
  31: [0, 0],
  32: [0, 0],
  33: [0, 0],
  34: [null, null],
  35: [80000, 220000],
  36: [50000, 150000],
  37: [0, 0],
  38: [50000, 150000],
  39: [60000, 150000],
  40: [0, 0],
  41: [0, 0],
  42: [0, 0],
  43: [null, null],
  44: [0, 0],
};

const statuses = {};
for (let id = 1; id <= 40; id += 1) statuses[id] = 'approved';
statuses[41] = 'pending';
statuses[42] = 'pending';
statuses[43] = 'rejected';
statuses[44] = 'draft';

const rejectReasons = {
  43: 'Thông tin an toàn chưa đầy đủ, cần bổ sung hướng dẫn và mùa nước lũ.',
};

const positiveTemplates = [
  (p) => `Mình rất thích ${p.highlight}. ${p.name} là điểm đáng ghé khi đến Hà Nội.`,
  (p) => `${p.name} có ${p.highlight}, không gian dễ chịu và phù hợp để thư giãn.`,
  (p) => `Đến ${p.name} thấy ${p.highlight}. Nhân viên và người dân xung quanh thân thiện.`,
  (p) => `Trải nghiệm tại ${p.name} rất đáng tiền nhờ ${p.highlight}. Sẽ quay lại cùng bạn bè.`,
];
const neutralTemplates = [
  (p) => `${p.name} có ${p.highlight}, nhưng ${p.drawback}. Nhìn chung vẫn ổn để ghé một lần.`,
  (p) => `Không gian ở ${p.name} bình thường. Điểm cộng là ${p.highlight}, điểm trừ là ${p.drawback}.`,
];
const negativeTemplates = [
  (p) => `Mình hơi thất vọng vì ${p.drawback}. ${p.name} chưa xứng với kỳ vọng.`,
  (p) => `${p.name} có ${p.highlight} nhưng ${p.drawback} làm trải nghiệm kém thoải mái.`,
];

const reviewTemplates = [
  { label: 'positive', rating: 5, template: positiveTemplates[0] },
  { label: 'positive', rating: 4, template: positiveTemplates[1] },
  { label: 'positive', rating: 5, template: positiveTemplates[2] },
  { label: 'positive', rating: 4, template: positiveTemplates[3] },
  { label: 'neutral', rating: 3, template: neutralTemplates[0] },
  { label: 'negative', rating: 2, template: negativeTemplates[0] },
];

const users = [
  { email: 'demo.owner@example.com', fullName: 'Chủ địa điểm Demo', role: 'owner' },
  { email: 'demo.tourist1@example.com', fullName: 'Nguyễn Minh Anh', role: 'tourist' },
  { email: 'demo.tourist2@example.com', fullName: 'Trần Quốc Bảo', role: 'tourist' },
  { email: 'demo.tourist3@example.com', fullName: 'Lê Thu Hà', role: 'tourist' },
  { email: 'demo.tourist4@example.com', fullName: 'Phạm Đức Huy', role: 'tourist' },
  { email: 'demo.tourist5@example.com', fullName: 'Hoàng Ngọc Mai', role: 'tourist' },
  { email: 'demo.tourist6@example.com', fullName: 'Vũ Anh Tuấn', role: 'tourist' },
];

const images = (id) => [
  `https://picsum.photos/seed/hanoi-${id}-1/800/600`,
  `https://picsum.photos/seed/hanoi-${id}-2/800/600`,
];

const queries = [
  'hồ gươm', 'đền ngọc sơn', 'phố cổ hà nội', 'văn miếu quốc tử giám', 'hoàng thành thăng long',
  'lăng bác', 'chùa một cột', 'nhà tù hỏa lò', 'bảo tàng dân tộc học', 'bảo tàng lịch sử',
  'bảo tàng mỹ thuật', 'bảo tàng phụ nữ', 'phủ tây hồ', 'chùa trấn quốc', 'chùa hương',
  'hồ tây', 'công viên thống nhất', 'công viên bách thảo', 'vườn quốc gia ba vì', 'làng gốm bát tràng',
  'làng lụa vạn phúc', 'làng quạt chàng sơn', 'chợ đồng xuân', 'chợ hôm', 'phố ẩm thực',
  'bún chả hà nội', 'cà phê đường tàu', 'cà phê view hồ', 'nhà hát lớn', 'múa rối nước',
  'triển lãm nghệ thuật', 'phố đi bộ', 'cầu long biên', 'cầu nhật tân', 'thủy cung cho trẻ em',
  'khu vui chơi gia đình', 'phố sách', 'phố đêm tạ hiện', 'bar rooftop', 'chợ đêm',
  'làng hoa tây tựu', 'vườn hoa hàng đậu', 'bãi đá sông hồng', 'quảng trường ba đình',
  'địa điểm tâm linh', 'kiến trúc cổ hà nội', 'nơi chụp ảnh đẹp', 'đi dạo cuối tuần',
  'quán cà phê yên tĩnh', 'món ăn đường phố', 'mua quà lưu niệm', 'chỗ vui chơi cho trẻ',
  'không gian ngoài trời', 'bảo tàng ở hà nội', 'di tích lịch sử', 'làng nghề truyền thống',
  'ngắm hoàng hôn', 'địa điểm hẹn hò', 'quán ăn gần hồ gươm', 'chụp ảnh kiến trúc',
];

function csvEscape(value) {
  if (value === null || value === undefined) return '';
  const text = String(value);
  if (/[",\n\r]/.test(text)) return `"${text.replace(/"/g, '""')}"`;
  return text;
}

function toCsv(headers, rows) {
  return `${headers.join(',')}\n${rows.map((row) => headers.map((header) => csvEscape(row[header])).join(',')).join('\n')}\n`;
}

function buildDemoOutputs({ now = new Date() } = {}) {
  const generatedAt = now.toISOString();
  const createdDate = generatedAt.slice(0, 10);

  const demoPlaces = places.map((place) => {
    const [priceMin, priceMax] = pricesByPlaceId[place.id] || [null, null];
    return {
      ...place,
      price_min: priceMin,
      price_max: priceMax,
      status: statuses[place.id],
      rejectReason: rejectReasons[place.id] || null,
      images: images(place.id),
      source: `seed-demo:place:${place.id}`,
      license: 'CC0-1.0',
      origin: 'synthetic',
      created_at: createdDate,
    };
  });

  const reviews = [];
  let reviewId = 1;
  for (const place of demoPlaces) {
    if (place.status !== 'approved') continue;
    reviewTemplates.forEach((item, index) => {
      reviews.push({
        id: reviewId,
        placeId: place.id,
        userIndex: index,
        rating: item.rating,
        text: item.template(place),
        label: item.label,
        source: `seed-demo:review:${reviewId}`,
        license: 'CC0-1.0',
        annotator: 'synthetic-demo',
        origin: 'synthetic',
        created_at: createdDate,
      });
      reviewId += 1;
    });
  }

  const queryRows = queries.map((text, index) => {
    const withLocation = index % 2 === 0;
    return {
      id: index + 1,
      text,
      lat: withLocation ? 21.0285 : null,
      lng: withLocation ? 105.8542 : null,
      origin: 'synthetic',
      created_at: createdDate,
    };
  });

  const demo = {
    version: 1,
    license: 'CC0-1.0',
    note: 'Dữ liệu demo tổng hợp do nhóm tự soạn; không phải dữ liệu đánh giá thực tế.',
    origin: 'synthetic',
    generated_at: generatedAt,
    users,
    places: demoPlaces,
    reviews,
  };

  const placeRows = demoPlaces.map((place) => ({
    id: place.id,
    name: place.name,
    description: place.description,
    tags: place.tags.join(';'),
    source: place.source,
    license: place.license,
    origin: place.origin,
    created_at: place.created_at,
  }));

  const reviewRows = reviews.map((review) => ({
    id: review.id,
    place_id: review.placeId,
    text: review.text,
    label: review.label,
    source: review.source,
    license: review.license,
    annotator: review.annotator,
    origin: review.origin,
    created_at: review.created_at,
  }));

  const annotationRows = reviews.slice(0, 200).map((review) => ({
    id: review.id,
    text: review.text,
    label_annotator_a: '',
    label_annotator_b: '',
    note: '',
    origin: review.origin,
    created_at: review.created_at,
  }));

  return {
    demo,
    placeRows,
    reviewRows,
    queryRows,
    annotationRows,
    csv: {
      places: toCsv(['id', 'name', 'description', 'tags', 'source', 'license', 'origin', 'created_at'], placeRows),
      reviews: toCsv(
        ['id', 'place_id', 'text', 'label', 'source', 'license', 'annotator', 'origin', 'created_at'],
        reviewRows,
      ),
      queries: toCsv(['id', 'text', 'lat', 'lng', 'origin', 'created_at'], queryRows),
      annotation: toCsv(
        ['id', 'text', 'label_annotator_a', 'label_annotator_b', 'note', 'origin', 'created_at'],
        annotationRows,
      ),
    },
  };
}

function parseCsvRows(text) {
  const rows = [];
  let row = [];
  let cell = '';
  let quoted = false;
  const source = String(text).replace(/^\uFEFF/, '');
  for (let i = 0; i < source.length; i += 1) {
    const ch = source[i];
    if (quoted) {
      if (ch === '"' && source[i + 1] === '"') {
        cell += '"';
        i += 1;
      } else if (ch === '"') {
        quoted = false;
      } else {
        cell += ch;
      }
    } else if (ch === '"') {
      quoted = true;
    } else if (ch === ',') {
      row.push(cell);
      cell = '';
    } else if (ch === '\n') {
      row.push(cell);
      rows.push(row);
      row = [];
      cell = '';
    } else if (ch !== '\r') {
      cell += ch;
    }
  }
  if (cell || row.length) {
    row.push(cell);
    rows.push(row);
  }
  return rows.filter((values) => values.some((value) => value !== ''));
}

function detectNonSyntheticData({ apiDataDir, aiDataDir }) {
  const protectedSources = [];
  const csvFiles = [
    path.join(aiDataDir, 'places.csv'),
    path.join(aiDataDir, 'reviews.csv'),
    path.join(aiDataDir, 'queries.csv'),
    path.join(aiDataDir, 'annotation', 'reviews_to_label.csv'),
  ];
  for (const file of csvFiles) {
    if (!fs.existsSync(file)) continue;
    const rows = parseCsvRows(fs.readFileSync(file, 'utf8'));
    if (!rows.length) continue;
    const originIndex = rows[0].map((header) => header.trim()).indexOf('origin');
    if (originIndex === -1) {
      protectedSources.push(`${file} (không có cột origin)`);
      continue;
    }
    const hasNonSynthetic = rows.slice(1).some((values) => (values[originIndex] || '').trim() !== 'synthetic');
    if (hasNonSynthetic) protectedSources.push(file);
  }

  const demoPath = path.join(apiDataDir, 'demo.json');
  if (fs.existsSync(demoPath)) {
    try {
      const demo = JSON.parse(fs.readFileSync(demoPath, 'utf8'));
      const hasNonSynthetic = (demo && demo.origin && demo.origin !== 'synthetic')
        || (Array.isArray(demo.places) && demo.places.some((place) => place && place.origin && place.origin !== 'synthetic'))
        || (Array.isArray(demo.reviews) && demo.reviews.some((review) => review && review.origin && review.origin !== 'synthetic'));
      if (hasNonSynthetic) protectedSources.push(demoPath);
    } catch (error) {
      protectedSources.push(`${demoPath} (không đọc được JSON)`);
    }
  }
  return protectedSources;
}

function writeDemoData({ apiDataDir = API_DATA, aiDataDir = AI_DATA, now = new Date(), force = false } = {}) {
  if (!force) {
    const protectedSources = detectNonSyntheticData({ apiDataDir, aiDataDir });
    if (protectedSources.length) {
      throw new Error(
        `DỪNG: không ghi đè dữ liệu thật (origin khác synthetic, ví dụ origin=team/public) tại: ${protectedSources.join(', ')}. `
        + 'Hãy sao lưu dữ liệu trước; chỉ dùng --force nếu thực sự muốn ghi đè.',
      );
    }
  }
  const built = buildDemoOutputs({ now });
  fs.mkdirSync(apiDataDir, { recursive: true });
  fs.mkdirSync(path.join(aiDataDir, 'annotation'), { recursive: true });
  fs.writeFileSync(path.join(apiDataDir, 'demo.json'), `${JSON.stringify(built.demo, null, 2)}\n`, 'utf8');
  fs.writeFileSync(path.join(aiDataDir, 'places.csv'), built.csv.places, 'utf8');
  fs.writeFileSync(path.join(aiDataDir, 'reviews.csv'), built.csv.reviews, 'utf8');
  fs.writeFileSync(path.join(aiDataDir, 'queries.csv'), built.csv.queries, 'utf8');
  fs.writeFileSync(path.join(aiDataDir, 'annotation', 'reviews_to_label.csv'), built.csv.annotation, 'utf8');
  return {
    places: built.placeRows.length,
    reviews: built.reviewRows.length,
    queries: built.queryRows.length,
    annotation: built.annotationRows.length,
  };
}

if (require.main === module) {
  const force = process.argv.includes('--force');
  try {
    const counts = writeDemoData({ force });
    console.log(`Đã sinh ${counts.places} địa điểm, ${counts.reviews} đánh giá, ${counts.queries} truy vấn.`);
  } catch (error) {
    console.error(error.message);
    process.exit(2);
  }
}

module.exports = { buildDemoOutputs, writeDemoData, detectNonSyntheticData };
