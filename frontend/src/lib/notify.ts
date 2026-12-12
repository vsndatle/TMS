import { notifications } from '@mantine/notifications';

/**
 * Cảnh báo không phải lỗi máy chủ (thao tác bị chặn ngay trên giao diện, ví dụ xóa dòng không được phép). `sticky`: không tự
 * đóng, dùng khi phần người dùng vừa nhập đã mất mà họ không bấm gì (phải đọc được).
 */
export const toastWarn = (message: string, title: string, sticky = false) => notifications.show({ color: 'orange', title, message, autoClose: sticky ? false : 8000 });
