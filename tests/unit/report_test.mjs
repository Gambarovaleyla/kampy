import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { deskActions, deskStatus, reportKinds } from '../../src/mobile/reports.ts';
import { MIN_PASSWORD } from '../../src/mobile/validation.ts';

// The app and the database must know the same kinds, and the app and the API the same shortest password.
const read = path => readFileSync(new URL('../../src/backend/' + path, import.meta.url), 'utf8');
const kinds = [...read('database/038_report_desk.sql').match(/target_type ENUM\((.*?)\)/s)[1].matchAll(/'(\w+)'/g)].map(match => match[1]);
assert.deepEqual(Object.keys(reportKinds).sort(), kinds.sort());
assert.equal(Number(read('src/AuthService.php').match(/strlen\(\$password\) < (\d+)/)[1]), MIN_PASSWORD);

const owner = { id: '2', suspended: false, club: false };
const item = { type: 'post', status: 'pending', gone: false, total: 2, owner };
assert.deepEqual(deskActions(item, '1'), ['remove', 'suspend', 'dismiss']);
assert.deepEqual(deskActions({ ...item, type: 'user' }, '1'), ['suspend', 'dismiss']);
assert.deepEqual(deskActions(item, '2'), ['remove', 'dismiss'], 'nobody suspends the own account');
assert.deepEqual(deskActions({ ...item, type: 'club', owner: { ...owner, club: true } }, '1'), ['remove', 'dismiss']);
assert.deepEqual(deskActions({ ...item, status: 'resolved', gone: true, owner: { ...owner, suspended: true } }, '1'), ['restore']);
assert.deepEqual(deskActions({ ...item, status: 'resolved', gone: true, owner: null }, '1'), []);
assert.equal(deskStatus(item), 'Gönderi · 2 şikâyet');
assert.equal(deskStatus({ ...item, status: 'dismissed' }), 'Gönderi · 2 şikâyet · Sorun görülmedi');
console.log('Report checks passed.');
