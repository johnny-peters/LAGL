(function () {
  window.LAGL = window.LAGL || {};

  var config = {
    owner: 'vaekeen',
    repo: 'LAGL',
    branch: 'main',
    contentRoot: 'content',
    storageKey: 'lagl.profile',
    checkinKey: 'lagl.checkin',
    dailyOverrideKey: 'lagl.dailyOverride',
    sessionCachePrefix: 'lagl.cache.v1.',
    remoteTimeoutMs: 5000,
    localTimeoutMs: 12000
  };

  config.repoUrl = 'https://github.com/' + config.owner + '/' + config.repo;
  config.rawBaseUrl =
    'https://raw.githubusercontent.com/' +
    config.owner +
    '/' +
    config.repo +
    '/' +
    config.branch;

  config.toRemoteUrl = function (relPath) {
    var clean = String(relPath || '').replace(/^\/+/, '');
    return config.rawBaseUrl + '/' + clean;
  };

  config.toLocalUrl = function (relPath) {
    var clean = String(relPath || '').replace(/^\/+/, '');
    return clean;
  };

  window.LAGL.config = config;
})();
