// Ảnh tạm (Wikimedia Commons) cho trang giới thiệu, thay bằng ảnh thật của homestay khi có.
export type Photo = { src: string; small: string; w: number; alt: string; kind: "land" | "room" | "food" };

const land = (id: string, alt: string): Photo => ({ src: `/assets/img/sapa-${id}.webp`, small: `/assets/img/sapa-${id}-640.webp`, w: 1600, alt, kind: "land" });
const old = (id: string, alt: string, kind: Photo["kind"], big = true): Photo => ({
  src: `/assets/img/photo-${id}${big ? "" : "-960"}.webp`, small: `/assets/img/photo-${id}-500.webp`, w: big ? 1280 : 960, alt, kind,
});

const L = {
  lead: land("15611681", "Ruộng bậc thang xanh vàng trên sườn đồi Sa Pa"),
  a: land("17515935", "Ruộng lúa chín uốn theo sườn đồi"),
  b: land("38216994", "Thung lũng ruộng bậc thang dưới núi, mây trắng phía trên"),
  c: land("163666982", "Ruộng bậc thang và dãy núi xanh ở xa"),
  d: land("88743780", "Ruộng bậc thang xanh bên con đường đất ven núi"),
  e: land("88812901", "Suối nhỏ chảy giữa ruộng lúa xanh"),
  f: land("88746937", "Ruộng lúa xanh dưới trời mây vùng núi"),
  g: land("145500475", "Đường làng ẩm sương dẫn vào bản giữa núi"),
  h: land("88741011", "Cánh đồng lúa xanh trải rộng dưới chân đồi"),
  i: land("88746932", "Nếp nhà gỗ nhỏ giữa ruộng lúa và rừng"),
};
const R = {
  pillow: old("m61856012", "Gối vải lanh kẻ sọc trên giường trắng, đèn tường và nắng bên cửa sổ", "room"),
  linen: old("m61847874", "Giường trải ga lanh xám sát tường gỗ trắng", "room"),
  seat: old("m61880133", "Ghế ngồi bên cửa sổ có gối tựa và đèn nhỏ", "room"),
  window: old("m61777357", "Cửa sổ trên giường ga sọc xám", "room"),
  wool: old("m61777177", "Chăn len gấp trên bàn gỗ trong ánh đèn ấm", "room"),
  lamp: old("d88", "Đèn gốm trên bàn cạnh giường, nắng chiều trên tường trắng", "room"),
  breakfast: old("m61665613", "Bình sữa nhỏ và bát trái cây, ngũ cốc bên cửa sổ sáng", "food"),
  bread: old("m150619721", "Bánh mì đen trong bát xanh và miếng bơ trên đĩa", "food", false),
};

// Thứ tự bộ ảnh: ảnh đầu dẫn trang, xen phong cảnh và phòng.
export const PHOTOS: Photo[] = [L.lead, R.pillow, L.a, R.linen, L.b, R.seat, L.c, R.window, L.d, R.wool, R.breakfast, L.e, R.lamp, L.f, R.bread, L.g, L.h, L.i];
export const ROOM_PHOTO_SETS: Photo[][] = [[R.pillow, R.linen], [R.seat, R.window], [R.wool, R.lamp], [R.window, R.pillow, R.seat]];

const c = (by: string, page: string, lic: string) => `<a href="${page}">${by}</a>, ${lic}`;
export const CREDITS = "Ảnh qua Wikimedia Commons: " + [
  c("Konstantin Krismer", "https://commons.wikimedia.org/wiki/File:Terraced_fields_Sa_Pa_Vietnam.JPG", "CC BY 3.0"),
  c("Pedro Alonso", "https://commons.wikimedia.org/wiki/File:Terraced_fields_Sa_Pa_1.jpg", "CC BY 2.0"),
  c("Ekrem Canli", "https://commons.wikimedia.org/wiki/File:Sa_Pa_Rice_Terrace_I.jpg", "CC BY-SA 3.0"),
  c("Eerin25", "https://commons.wikimedia.org/wiki/File:Rice_terraces_in_Sapa,_Vietnam.jpg", "CC0"),
  c("Christophe95", "https://commons.wikimedia.org/wiki/File:Rice_terraces_in_Lao_Ch%E1%BA%A3i_01.jpg", "CC BY-SA 4.0"),
  c("Christophe95", "https://commons.wikimedia.org/wiki/File:Rice_terraces_in_Lao_Ch%E1%BA%A3i_03.jpg", "CC BY-SA 4.0"),
  c("Christophe95", "https://commons.wikimedia.org/wiki/File:Rice_terraces_in_Sa_Pa_01.jpg", "CC BY-SA 4.0"),
  c("Christophe95", "https://commons.wikimedia.org/wiki/File:Rice_terraces_in_Sa_Pa_02.jpg", "CC BY-SA 4.0"),
  c("Christophe95", "https://commons.wikimedia.org/wiki/File:Rice_terraces_in_Sa_Pa_04.jpg", "CC BY-SA 4.0"),
  c("Jakub Hałun", "https://commons.wikimedia.org/wiki/File:Road_and_paddy_fields_in_Sa_Pa,_Vietnam,_20240126_1202_3586.jpg", "CC BY 4.0"),
  c("Nik Lanús", "https://commons.wikimedia.org/wiki/File:Buenos_Aires,_Argentina_(Unsplash_YMOHw3F1Hdk).jpg", "CC0"),
  c("Kelly Sikkema", "https://commons.wikimedia.org/wiki/File:Kelly_Sikkema_2016-03-09_(Unsplash).jpg", "CC0"),
  c("Bekah Russom", "https://commons.wikimedia.org/wiki/File:Bekah_Russom_2017-04-02_(Unsplash).jpg", "CC0"),
  c("LoMit", "https://commons.wikimedia.org/wiki/File:Lamp_with_a_lampshade_illuminated_by_sunlight.jpg", "CC BY-SA 4.0"),
  c("Irene van der Poel", "https://commons.wikimedia.org/wiki/File:Cozy_bed_by_a_windowsill_(Unsplash).jpg", "CC0"),
  c("Viktoria Hall-Waldhauser", "https://commons.wikimedia.org/wiki/File:Bedroom_window_(Unsplash).jpg", "CC0"),
  c("Carissa Gan", "https://commons.wikimedia.org/wiki/File:Healthy_Breakfast_1_(Unsplash).jpg", "CC0"),
  c("Friedrich Haag", "https://commons.wikimedia.org/wiki/File:Brot_003_2019_03_22.jpg", "CC BY-SA 4.0"),
].join("; ") + ".";
