/* LiensBrows: kleine, afhankelijkheidsvrije koppeling met Supabase (Auth + REST).
   De sleutel hieronder is de PUBLIEKE (publishable) sleutel: die is bedoeld om in
   de browser te staan. Alle beveiliging zit in de database (Row Level Security en
   functies die zelf rechten controleren). Geheime sleutels staan hier nooit. */
(function () {
  'use strict';
  var URL_ = 'https://amyvbsszrlrvhajemrzd.supabase.co';
  var KEY = 'sb_publishable_ieW4DP6mkAwHT8KJUk-B4w_9rwUhMHH';

  function Supa(storageKey, storage) {
    this.k = storageKey;
    this.store = storage || window.sessionStorage;
    try { this.session = JSON.parse(this.store.getItem(this.k) || 'null'); } catch (e) { this.session = null; }
    this._refreshing = null;
  }

  Supa.prototype._save = function (s) {
    this.session = s;
    if (s) this.store.setItem(this.k, JSON.stringify(s)); else this.store.removeItem(this.k);
  };

  Supa.prototype.user = function () { return this.session ? this.session.user : null; };

  function friendly(status, data) {
    var msg = data && (data.message || data.msg || data.error_description || data.error);
    var code = data && data.code;
    if (status === 400 && /invalid login|invalid_credentials/i.test(msg || '')) return 'E-mailadres of wachtwoord klopt niet.';
    if (/email not confirmed/i.test(msg || '')) return 'Dit e-mailadres is nog niet bevestigd.';
    if (code === '23505') return 'Dit bestaat al (bijvoorbeeld een klant met hetzelfde e-mailadres).';
    if (code === '23514') return 'Een of meer velden hebben een ongeldige waarde.';
    if (code === '42501' || status === 401 || status === 403) return msg && !/permission denied/i.test(msg) ? msg : 'Geen toegang. Log opnieuw in.';
    if (status === 429) return 'Te veel pogingen. Wacht even en probeer het opnieuw.';
    return msg || ('Er ging iets mis (' + status + ').');
  }

  Supa.prototype._fetch = async function (path, opt) {
    opt = opt || {};
    var headers = { apikey: KEY, 'Content-Type': 'application/json' };
    if (opt.auth !== false) {
      var t = await this.token();
      if (t) headers.Authorization = 'Bearer ' + t;
    }
    if (opt.headers) for (var h in opt.headers) headers[h] = opt.headers[h];
    var res;
    try {
      res = await fetch(URL_ + path, { method: opt.method || 'GET', headers: headers,
        body: opt.body !== undefined ? JSON.stringify(opt.body) : undefined });
    } catch (e) {
      throw new Error('Geen verbinding. Controleer je internet en probeer opnieuw.');
    }
    var text = await res.text();
    var data = null;
    if (text) { try { data = JSON.parse(text); } catch (e) { data = { message: text }; } }
    if (!res.ok) {
      var err = new Error(friendly(res.status, data));
      err.status = res.status; err.code = data && data.code;
      throw err;
    }
    return data;
  };

  Supa.prototype.token = async function () {
    var s = this.session;
    if (!s) return null;
    if (Date.now() / 1000 < (s.expires_at || 0) - 60) return s.access_token;
    if (!this._refreshing) {
      var self = this;
      this._refreshing = this._fetch('/auth/v1/token?grant_type=refresh_token',
        { method: 'POST', auth: false, body: { refresh_token: s.refresh_token } })
        .then(function (d) { self._save(d); return d.access_token; })
        .catch(function (e) { self._save(null); throw new Error('Je sessie is verlopen. Log opnieuw in.'); })
        .finally(function () { self._refreshing = null; });
    }
    return this._refreshing;
  };

  Supa.prototype.signIn = async function (email, password) {
    var d = await this._fetch('/auth/v1/token?grant_type=password',
      { method: 'POST', auth: false, body: { email: email, password: password } });
    this._save(d);
    return d.user;
  };

  Supa.prototype.signOut = async function () {
    try { if (this.session) await this._fetch('/auth/v1/logout', { method: 'POST' }); } catch (e) { /* lokaal toch uitloggen */ }
    this._save(null);
  };

  /* REST: path zoals 'customers?select=*&id=eq.123' */
  Supa.prototype.get = function (path) { return this._fetch('/rest/v1/' + path); };
  Supa.prototype.insert = function (table, row) {
    return this._fetch('/rest/v1/' + table, { method: 'POST', body: row, headers: { Prefer: 'return=representation' } });
  };
  Supa.prototype.update = function (pathWithFilter, patch) {
    return this._fetch('/rest/v1/' + pathWithFilter, { method: 'PATCH', body: patch, headers: { Prefer: 'return=representation' } });
  };
  Supa.prototype.remove = function (pathWithFilter) {
    return this._fetch('/rest/v1/' + pathWithFilter, { method: 'DELETE' });
  };
  Supa.prototype.rpc = function (fn, args) {
    return this._fetch('/rest/v1/rpc/' + fn, { method: 'POST', body: args || {} });
  };

  window.Supa = Supa;
})();
