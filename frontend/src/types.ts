export type Account = {
  email: string;
  invitationOrigin: string;
  tenant: { id: string; slug: string; publicId: string; name: string };
};
export type Session = { csrf: string; account: Account };
export type Attendance = "attending" | "not_attending" | "unsure";
export type Guest = {
  id: string;
  name: string;
  displayName: string;
  phone: string;
  link: string | null;
  active: 0 | 1;
  createdAt: number;
  deviceCount: number;
  sentAt?: number | null;
  deviceLimit: number | null;
  unlimited: boolean;
  response: null | {
    attendance: Attendance;
    guestCount: number;
    message: string;
    hidden: boolean;
    updatedAt: string;
  };
};
export type GiftOption =
  | { type: "account"; bank: string; number: string; owner: string }
  | { type: "address"; recipient: string; address: string; phone: string };
export type SectionFadeIn = { mode?: string; animation?: string; duration?: number };
export type Content = {
  settings: Record<string, string | GiftOption[]> & { fadeInSections?: Record<string, SectionFadeIn> };
  media: Record<string, string>;
};
export type API = <T>(
  path: string,
  method?: string,
  value?: unknown,
  type?: string,
) => Promise<T>;
export type Confirm = (
  message: string,
  title: string,
  action: string,
) => Promise<boolean>;
