# registry.sampledge.com/samp-connect/clamav:1.0.0 (docs/security.md → ClamAV)
FROM clamav/clamav:stable
# Defaults; environment/clamav.env can change them.
ENV CLAMD_CONF_StreamMaxLength=2100M \
    CLAMD_CONF_MaxScanSize=2000M \
    CLAMD_CONF_MaxFileSize=2000M \
    CLAMD_CONF_MaxScanTime=600000 \
    CLAMD_CONF_MaxRecursion=17 \
    CLAMD_CONF_MaxFiles=50000 \
    CLAMD_CONF_AlertExceedsMax=yes \
    CLAMD_CONF_AlertEncrypted=yes \
    CLAMD_CONF_AlertOLE2Macros=yes \
    CLAMD_CONF_AlertBrokenExecutables=yes \
    FRESHCLAM_CHECKS=12 \
    CLAMD_CONF_ConcurrentDatabaseReload=no
COPY rules/ /opt/samp-connect/rules/
COPY start.sh /opt/samp-connect/start.sh
ENTRYPOINT ["/sbin/tini", "--", "sh", "/opt/samp-connect/start.sh"]
