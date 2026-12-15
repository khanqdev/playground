// 36 ảnh thú pixel art 160 x 200 (gốc 40 x 50, đã khử nhiễu và phóng 4 lần bằng Scale2x; nền ô đã vẽ sẵn). Id `pieces1`...`pieces36` theo tên file gốc.
import pieces1 from "./assets/pieces1.png";
import pieces2 from "./assets/pieces2.png";
import pieces3 from "./assets/pieces3.png";
import pieces4 from "./assets/pieces4.png";
import pieces5 from "./assets/pieces5.png";
import pieces6 from "./assets/pieces6.png";
import pieces7 from "./assets/pieces7.png";
import pieces8 from "./assets/pieces8.png";
import pieces9 from "./assets/pieces9.png";
import pieces10 from "./assets/pieces10.png";
import pieces11 from "./assets/pieces11.png";
import pieces12 from "./assets/pieces12.png";
import pieces13 from "./assets/pieces13.png";
import pieces14 from "./assets/pieces14.png";
import pieces15 from "./assets/pieces15.png";
import pieces16 from "./assets/pieces16.png";
import pieces17 from "./assets/pieces17.png";
import pieces18 from "./assets/pieces18.png";
import pieces19 from "./assets/pieces19.png";
import pieces20 from "./assets/pieces20.png";
import pieces21 from "./assets/pieces21.png";
import pieces22 from "./assets/pieces22.png";
import pieces23 from "./assets/pieces23.png";
import pieces24 from "./assets/pieces24.png";
import pieces25 from "./assets/pieces25.png";
import pieces26 from "./assets/pieces26.png";
import pieces27 from "./assets/pieces27.png";
import pieces28 from "./assets/pieces28.png";
import pieces29 from "./assets/pieces29.png";
import pieces30 from "./assets/pieces30.png";
import pieces31 from "./assets/pieces31.png";
import pieces32 from "./assets/pieces32.png";
import pieces33 from "./assets/pieces33.png";
import pieces34 from "./assets/pieces34.png";
import pieces35 from "./assets/pieces35.png";
import pieces36 from "./assets/pieces36.png";

export interface Animal {
  id: string;
  name: string;
  src: string;
}

// Ảnh chưa có tên riêng nên đặt tên theo số thứ tự để đọc cho trình đọc màn hình.
export const ANIMALS: Animal[] = [
  { id: "pieces1", name: "Thú 1", src: pieces1 },
  { id: "pieces2", name: "Thú 2", src: pieces2 },
  { id: "pieces3", name: "Thú 3", src: pieces3 },
  { id: "pieces4", name: "Thú 4", src: pieces4 },
  { id: "pieces5", name: "Thú 5", src: pieces5 },
  { id: "pieces6", name: "Thú 6", src: pieces6 },
  { id: "pieces7", name: "Thú 7", src: pieces7 },
  { id: "pieces8", name: "Thú 8", src: pieces8 },
  { id: "pieces9", name: "Thú 9", src: pieces9 },
  { id: "pieces10", name: "Thú 10", src: pieces10 },
  { id: "pieces11", name: "Thú 11", src: pieces11 },
  { id: "pieces12", name: "Thú 12", src: pieces12 },
  { id: "pieces13", name: "Thú 13", src: pieces13 },
  { id: "pieces14", name: "Thú 14", src: pieces14 },
  { id: "pieces15", name: "Thú 15", src: pieces15 },
  { id: "pieces16", name: "Thú 16", src: pieces16 },
  { id: "pieces17", name: "Thú 17", src: pieces17 },
  { id: "pieces18", name: "Thú 18", src: pieces18 },
  { id: "pieces19", name: "Thú 19", src: pieces19 },
  { id: "pieces20", name: "Thú 20", src: pieces20 },
  { id: "pieces21", name: "Thú 21", src: pieces21 },
  { id: "pieces22", name: "Thú 22", src: pieces22 },
  { id: "pieces23", name: "Thú 23", src: pieces23 },
  { id: "pieces24", name: "Thú 24", src: pieces24 },
  { id: "pieces25", name: "Thú 25", src: pieces25 },
  { id: "pieces26", name: "Thú 26", src: pieces26 },
  { id: "pieces27", name: "Thú 27", src: pieces27 },
  { id: "pieces28", name: "Thú 28", src: pieces28 },
  { id: "pieces29", name: "Thú 29", src: pieces29 },
  { id: "pieces30", name: "Thú 30", src: pieces30 },
  { id: "pieces31", name: "Thú 31", src: pieces31 },
  { id: "pieces32", name: "Thú 32", src: pieces32 },
  { id: "pieces33", name: "Thú 33", src: pieces33 },
  { id: "pieces34", name: "Thú 34", src: pieces34 },
  { id: "pieces35", name: "Thú 35", src: pieces35 },
  { id: "pieces36", name: "Thú 36", src: pieces36 },
];
