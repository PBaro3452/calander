// Service quản lý toàn bộ state của tính năng Calendar bằng Angular Signals.
// Đây là "nguồn sự thật" duy nhất — mọi component (mini calendar, các view,
// modal tạo/sửa, popover chi tiết) đều đọc/ghi qua service này, không tự giữ state riêng.
//
// GIAI ĐOẠN 2 (khi nối backend thật): thay nội dung các phương thức
// saveEvent / deleteEvent / findConflicts bằng lời gọi HTTP tới NestJS,
// và có thể chuyển `events` thành kết quả của một resource/HttpResource
// thay vì signal thuần load từ mock-events.ts.

import { Injectable, computed, signal } from '@angular/core';
import { CalendarEvent, EventKind, ViewMode } from './calendar.types';
import { addDays, addMonths, addYears, startOfDay } from './date-utils';
import { MOCK_EVENTS } from './mock-events';

let localIdCounter = 1;

@Injectable({ providedIn: 'root' })
export class CalendarStateService {
  /** Toàn bộ sự kiện đang có. Tạm thời lưu trong bộ nhớ trình duyệt (mất khi F5). */
  readonly events = signal<CalendarEvent[]>(MOCK_EVENTS);

  /** Chế độ xem hiện tại: ngày / tuần / tháng / năm */
  readonly viewMode = signal<ViewMode>('week');

  /** Ngày mà người dùng đang "đứng" để xem — mọi view đều tính toán dựa trên ngày này */
  readonly viewedDate = signal<Date>(startOfDay(new Date()));

  /** id sự kiện đang mở popover chi tiết (null = không có popover nào đang mở) */
  readonly selectedEventId = signal<string | null>(null);

  /** Modal tạo/sửa sự kiện đang mở hay không */
  readonly isFormOpen = signal(false);
  /** id sự kiện đang sửa (null = đang tạo mới) */
  readonly editingEventId = signal<string | null>(null);
  readonly formInitialKind = signal<EventKind>('event');
  readonly formInitialStart = signal<Date>(new Date());

  private readonly today = new Date();

  readonly selectedEvent = computed(
    () => this.events().find((e) => e.id === this.selectedEventId()) ?? null,
  );

  readonly editingEvent = computed(
    () => this.events().find((e) => e.id === this.editingEventId()) ?? null,
  );

  isToday(d: Date): boolean {
    const t = this.today;
    return (
      d.getFullYear() === t.getFullYear() &&
      d.getMonth() === t.getMonth() &&
      d.getDate() === t.getDate()
    );
  }

  goToday(): void {
    this.viewedDate.set(startOfDay(new Date()));
  }

  goPrev(): void {
    this.shift(-1);
  }

  goNext(): void {
    this.shift(1);
  }

  private shift(direction: 1 | -1): void {
    const d = this.viewedDate();
    switch (this.viewMode()) {
      case 'day':
        this.viewedDate.set(addDays(d, direction));
        break;
      case 'week':
        this.viewedDate.set(addDays(d, direction * 7));
        break;
      case 'month':
        this.viewedDate.set(addMonths(d, direction));
        break;
      case 'year':
        this.viewedDate.set(addYears(d, direction));
        break;
    }
  }

  setViewMode(mode: ViewMode): void {
    this.viewMode.set(mode);
  }

  /** Người dùng bấm chọn 1 ngày cụ thể (từ mini calendar / month view / year view) */
  selectDate(d: Date, switchToDayView = false): void {
    this.viewedDate.set(startOfDay(d));
    if (switchToDayView) this.viewMode.set('day');
  }

  selectEvent(id: string): void {
    this.selectedEventId.set(id);
  }

  closeDetail(): void {
    this.selectedEventId.set(null);
  }

  openCreateForm(kind: EventKind = 'event', start?: Date): void {
    this.editingEventId.set(null);
    this.formInitialKind.set(kind);
    this.formInitialStart.set(start ?? new Date());
    this.isFormOpen.set(true);
    this.selectedEventId.set(null);
  }

  openEditForm(event: CalendarEvent): void {
    this.editingEventId.set(event.id);
    this.formInitialKind.set(event.kind);
    this.formInitialStart.set(event.start);
    this.isFormOpen.set(true);
    this.selectedEventId.set(null);
  }

  closeForm(): void {
    this.isFormOpen.set(false);
    this.editingEventId.set(null);
  }

  /**
   * Cảnh báo trùng lịch: trả về các sự kiện (không phải "Việc cần làm", không phải "Cả ngày")
   * có khoảng thời gian giao nhau với [start, end) đang xét.
   *
   * GIAI ĐOẠN 2: nên chạy lại kiểm tra này ở server (NestJS) ngay trước khi INSERT,
   * vì dữ liệu ở client có thể cũ hơn dữ liệu thật trên server (người khác vừa thêm event).
   * Bảng `events` đã có sẵn GIST index trên tstzrange(start_time, end_time) để việc
   * này chạy nhanh ở phía Postgres.
   */
  findConflicts(start: Date, end: Date, excludeId?: string): CalendarEvent[] {
    return this.events().filter((e) => {
      if (e.id === excludeId) return false;
      if (e.isAllDay || e.kind === 'task') return false;
      return start < e.end && end > e.start;
    });
  }

  saveEvent(draft: Omit<CalendarEvent, 'id'> & { id?: string }): void {
    if (draft.id) {
      this.events.update((list) =>
        list.map((e) => (e.id === draft.id ? ({ ...draft, id: draft.id } as CalendarEvent) : e)),
      );
    } else {
      const newEvent: CalendarEvent = { ...draft, id: `local-${localIdCounter++}` };
      this.events.update((list) => [...list, newEvent]);
    }
    this.closeForm();
  }

  deleteEvent(id: string): void {
    this.events.update((list) => list.filter((e) => e.id !== id));
    this.selectedEventId.set(null);
  }
}
