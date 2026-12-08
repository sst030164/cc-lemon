// Material Symbols (Rounded) の SVG を文字列として取り込む（Apache-2.0）
import add from '@material-design-icons/svg/round/add.svg?raw';
import arrowBack from '@material-design-icons/svg/round/arrow_back.svg?raw';
import chevronLeft from '@material-design-icons/svg/round/chevron_left.svg?raw';
import chevronRight from '@material-design-icons/svg/round/chevron_right.svg?raw';
import calendar from '@material-design-icons/svg/round/calendar_month.svg?raw';
import book from '@material-design-icons/svg/round/menu_book.svg?raw';
import settings from '@material-design-icons/svg/round/settings.svg?raw';
import del from '@material-design-icons/svg/round/delete.svg?raw';
import close from '@material-design-icons/svg/round/close.svg?raw';
import search from '@material-design-icons/svg/round/search.svg?raw';
import edit from '@material-design-icons/svg/round/edit.svg?raw';
import pdf from '@material-design-icons/svg/round/picture_as_pdf.svg?raw';
import photo from '@material-design-icons/svg/round/add_photo_alternate.svg?raw';
import sparkle from '@material-design-icons/svg/round/auto_awesome.svg?raw';
import check from '@material-design-icons/svg/round/check.svg?raw';
import save from '@material-design-icons/svg/round/save.svg?raw';
import download from '@material-design-icons/svg/round/download.svg?raw';
import upload from '@material-design-icons/svg/round/upload.svg?raw';
import bulb from '@material-design-icons/svg/round/lightbulb.svg?raw';
import swap from '@material-design-icons/svg/round/swap_horiz.svg?raw';
import remove from '@material-design-icons/svg/round/remove.svg?raw';
import today from '@material-design-icons/svg/round/today.svg?raw';
import label from '@material-design-icons/svg/round/label.svg?raw';
import info from '@material-design-icons/svg/round/info.svg?raw';
import dining from '@material-design-icons/svg/round/restaurant.svg?raw';

export const ICONS = {
  add, arrowBack, chevronLeft, chevronRight, calendar, book, settings, del, close, search, edit, pdf, photo,
  sparkle, check, save, download, upload, bulb, swap, remove, today, label, info, dining,
};
export type IconName = keyof typeof ICONS;
