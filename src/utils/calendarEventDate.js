import moment from 'moment';

export default function calendarEventDate(event) {
  return event.start?.dateTime ? moment(event.start.dateTime).format('YYYY-MM-DD') : event.start?.date;
}
