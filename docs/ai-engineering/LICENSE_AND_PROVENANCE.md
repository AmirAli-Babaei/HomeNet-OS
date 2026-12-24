# مجوز، منشأ و زنجیره تأمین

- برای هر مخزن third-party: URL، commit، تاریخ، LICENSE، submodules، release، checksum و دلیل استفاده ثبت شود.
- MIT/Apache/GPL را با هم اشتباه نگیر؛ فایل‌ها طبق مجوز خودشان استفاده شوند.
- Vendor blobs ممکن است مجوز توزیع یا بازنشر نداشته باشند.
- سورس upstream را ابتدا در `research/upstream/` به‌عنوان reference نگه دار.
- نسخه compiler، SDK، package feed، patch set و build flags ثبت شود.
- برای Build، SBOM با Syft و vulnerability report با Grype/Trivy تولید شود.
- Hash artifactها با SHA-256 ثبت شود.
- API key، password، signing key، IMEI، serial یا calibration data در Git قرار نگیرد.
