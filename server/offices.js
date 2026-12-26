// Each office differs in what can be done and reached there. The real permissions are enforced by /usr/local/sbin/office on the workshop server.
export const OFFICE = {
  workshop: { name: 'Workshop', work: 'software development and making things', net: true, open: true, can: 'Internet, ~/shared, write to the common folder /srv/office/workshop, read the Lab material' },
  lab: { name: 'Lab', work: 'research and data analysis', net: true, open: true, can: 'Internet, ~/shared, write to the common folder /srv/office/lab' },
  studio: { name: 'Studio', work: 'writing, art, music and video', net: false, open: true, can: 'No internet, ~/shared, write to the common folder /srv/office/studio, read the Lab material' },
  control: { name: 'Server Room', work: 'server checks and upkeep', net: false, open: false, can: 'No internet, read the common folders of every office, write to /srv/office/control' },
};
export const allowed = (a, id) => a.access ? a.access.includes(id) : OFFICE[id].open;
export const passes = a => Object.keys(OFFICE).filter(k => allowed(a, k));
