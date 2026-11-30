export namespace app {
	
	export class BatchResult {
	    added: number;
	    failed: string[];
	
	    static createFrom(source: any = {}) {
	        return new BatchResult(source);
	    }
	
	    constructor(source: any = {}) {
	        if ('string' === typeof source) source = JSON.parse(source);
	        this.added = source["added"];
	        this.failed = source["failed"];
	    }
	}
	export class LicenseState {
	    activated: boolean;
	    licenseKey: string;
	    tokenPresent: boolean;
	    entitlement: license.Entitlement;
	    deviceId: string;
	    offlineGrace: boolean;
	
	    static createFrom(source: any = {}) {
	        return new LicenseState(source);
	    }
	
	    constructor(source: any = {}) {
	        if ('string' === typeof source) source = JSON.parse(source);
	        this.activated = source["activated"];
	        this.licenseKey = source["licenseKey"];
	        this.tokenPresent = source["tokenPresent"];
	        this.entitlement = this.convertValues(source["entitlement"], license.Entitlement);
	        this.deviceId = source["deviceId"];
	        this.offlineGrace = source["offlineGrace"];
	    }
	
		convertValues(a: any, classs: any, asMap: boolean = false): any {
		    if (!a) {
		        return a;
		    }
		    if (a.slice && a.map) {
		        return (a as any[]).map(elem => this.convertValues(elem, classs));
		    } else if ("object" === typeof a) {
		        if (asMap) {
		            for (const key of Object.keys(a)) {
		                a[key] = new classs(a[key]);
		            }
		            return a;
		        }
		        return new classs(a);
		    }
		    return a;
		}
	}
	export class Settings {
	    downloadDir: string;
	    licenseApiUrl: string;
	    updateUrl: string;
	    maxConcurrent: number;
	    speedLimitKiB: number;
	
	    static createFrom(source: any = {}) {
	        return new Settings(source);
	    }
	
	    constructor(source: any = {}) {
	        if ('string' === typeof source) source = JSON.parse(source);
	        this.downloadDir = source["downloadDir"];
	        this.licenseApiUrl = source["licenseApiUrl"];
	        this.updateUrl = source["updateUrl"];
	        this.maxConcurrent = source["maxConcurrent"];
	        this.speedLimitKiB = source["speedLimitKiB"];
	    }
	}

}

export namespace downloader {
	
	export class Job {
	    id: string;
	    url: string;
	    fileName: string;
	    savePath: string;
	    tempPath: string;
	    status: string;
	    engine: string;
	    totalBytes: number;
	    downloaded: number;
	    bytesPerSec: number;
	    etaSeconds: number;
	    error?: string;
	    supportsRange: boolean;
	    // Go type: time
	    scheduledAt?: any;
	    // Go type: time
	    createdAt: any;
	    // Go type: time
	    updatedAt: any;
	    // Go type: time
	    completedAt?: any;
	
	    static createFrom(source: any = {}) {
	        return new Job(source);
	    }
	
	    constructor(source: any = {}) {
	        if ('string' === typeof source) source = JSON.parse(source);
	        this.id = source["id"];
	        this.url = source["url"];
	        this.fileName = source["fileName"];
	        this.savePath = source["savePath"];
	        this.tempPath = source["tempPath"];
	        this.status = source["status"];
	        this.engine = source["engine"];
	        this.totalBytes = source["totalBytes"];
	        this.downloaded = source["downloaded"];
	        this.bytesPerSec = source["bytesPerSec"];
	        this.etaSeconds = source["etaSeconds"];
	        this.error = source["error"];
	        this.supportsRange = source["supportsRange"];
	        this.scheduledAt = this.convertValues(source["scheduledAt"], null);
	        this.createdAt = this.convertValues(source["createdAt"], null);
	        this.updatedAt = this.convertValues(source["updatedAt"], null);
	        this.completedAt = this.convertValues(source["completedAt"], null);
	    }
	
		convertValues(a: any, classs: any, asMap: boolean = false): any {
		    if (!a) {
		        return a;
		    }
		    if (a.slice && a.map) {
		        return (a as any[]).map(elem => this.convertValues(elem, classs));
		    } else if ("object" === typeof a) {
		        if (asMap) {
		            for (const key of Object.keys(a)) {
		                a[key] = new classs(a[key]);
		            }
		            return a;
		        }
		        return new classs(a);
		    }
		    return a;
		}
	}

}

export namespace license {
	
	export class Features {
	    maxConcurrent: number;
	    batchDownload: boolean;
	    convert: boolean;
	    speedLimit: boolean;
	    schedule: boolean;
	    urlListImport: boolean;
	
	    static createFrom(source: any = {}) {
	        return new Features(source);
	    }
	
	    constructor(source: any = {}) {
	        if ('string' === typeof source) source = JSON.parse(source);
	        this.maxConcurrent = source["maxConcurrent"];
	        this.batchDownload = source["batchDownload"];
	        this.convert = source["convert"];
	        this.speedLimit = source["speedLimit"];
	        this.schedule = source["schedule"];
	        this.urlListImport = source["urlListImport"];
	    }
	}
	export class Entitlement {
	    tier: string;
	    features: Features;
	    expiresAt?: string;
	    deviceId: string;
	    licenseKeyMasked: string;
	
	    static createFrom(source: any = {}) {
	        return new Entitlement(source);
	    }
	
	    constructor(source: any = {}) {
	        if ('string' === typeof source) source = JSON.parse(source);
	        this.tier = source["tier"];
	        this.features = this.convertValues(source["features"], Features);
	        this.expiresAt = source["expiresAt"];
	        this.deviceId = source["deviceId"];
	        this.licenseKeyMasked = source["licenseKeyMasked"];
	    }
	
		convertValues(a: any, classs: any, asMap: boolean = false): any {
		    if (!a) {
		        return a;
		    }
		    if (a.slice && a.map) {
		        return (a as any[]).map(elem => this.convertValues(elem, classs));
		    } else if ("object" === typeof a) {
		        if (asMap) {
		            for (const key of Object.keys(a)) {
		                a[key] = new classs(a[key]);
		            }
		            return a;
		        }
		        return new classs(a);
		    }
		    return a;
		}
	}

}

export namespace update {
	
	export class Result {
	    currentVersion: string;
	    latestVersion: string;
	    updateAvailable: boolean;
	    notes: string;
	    downloadUrl?: string;
	    checkedAt: string;
	
	    static createFrom(source: any = {}) {
	        return new Result(source);
	    }
	
	    constructor(source: any = {}) {
	        if ('string' === typeof source) source = JSON.parse(source);
	        this.currentVersion = source["currentVersion"];
	        this.latestVersion = source["latestVersion"];
	        this.updateAvailable = source["updateAvailable"];
	        this.notes = source["notes"];
	        this.downloadUrl = source["downloadUrl"];
	        this.checkedAt = source["checkedAt"];
	    }
	}

}

