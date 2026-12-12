/** Một lựa chọn của ô chọn (TreeSelect, IdSelect, cột chọn của SheetGrid), cùng dạng với MES */
export interface GroupedOption {
  value: string;
  label: string;
  /** Các nhóm chứa lựa chọn, từ ngoài vào trong: danh sách mở ra thành cây thu gọn được */
  groups?: string[];
  /** Chữ tìm được ngoài nhãn, mã và tên nhóm (ví dụ mã danh mục, mã số thuế) */
  keywords?: string;
}
