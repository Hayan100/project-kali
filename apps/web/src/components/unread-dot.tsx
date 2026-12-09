/** Red count badge for unread Messages, pushed to the end of a menu row. */
export const UnreadDot = ({ count }: { count: number }) => (
  <span
    role="status"
    aria-label={`${count} unread ${count === 1 ? 'message' : 'messages'}`}
    className="ml-auto grid min-w-5 place-items-center rounded-full bg-primary px-1.5 text-xs font-semibold leading-5 text-white"
  >
    {count > 9 ? '9+' : count}
  </span>
);
