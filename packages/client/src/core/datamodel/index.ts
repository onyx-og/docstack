import { Patch } from "@docstack/shared";
import semver from "semver";

const syspatches: Patch[] = [];
// TODO: implement _rev auto handler:
// If patches include updates to existing documents, 
// we need to ensure that the _rev field is handled correctly to avoid conflicts.

const sys_001: Patch = {
    "_id": "~sys-0.0.1",
    "~class": "patch",
    "version": "0.0.1",
    "target": "system",
    "changelog": "### Initial patch with originators: Class and Domain",
    "docs": [
        {
            "_id": "class",
            "active": true,
            "name": "class",
            "description": "A class document representing a data model class",
            "~class": "~self",
            "schema": {
                "name": {
                    "name": "name",
                    "type": "string",
                    "config": {
                        "primaryKey": true,
                        "mandatory": true,
                        "isArray": false,
                        "maxLength": 100
                    }
                },
                "description": {
                    "name": "description",
                    "type": "string",
                    "config": {
                        "mandatory": false,
                        "isArray": false,
                        "maxLength": 500
                    }
                },
                "~class": {
                    "name": "~class",
                    "type": "string",
                    "config": {
                        "mandatory": true,
                        "isArray": false,
                        "maxLength": 50,
                        "defaultValue": "class"
                    }
                },
                "schema": { "name": "schema", "type": "object", "config": { "maxLength": 1000, "isArray": false } },
            }
        },
        {
            "_id": "domain",
            "active": true,
            "name": "domain",
            "description": "A domain document representing a data model domain",
            "~class": "~self",
            "schema": {
                "~class": { name: "~class", type: "string", config: { defaultValue: "domain" } },
                "relation": {
                    name: "relation", type: "enum", config: {
                        isArray: false, values: [
                            { value: "1:1" }, { value: "1:N" }, { value: "N:1" }, { value: "N:N" }
                        ]
                    }
                },
                "sourceClass": {
                    name: "sourceClass",
                    type: "foreign_key",
                    config: {
                        targetClass: "class",
                        isArray: false
                    }
                },
                "targetClass": {
                    name: "targetClass",
                    type: "foreign_key",
                    config: {
                        targetClass: "class",
                        isArray: false
                    }
                },
            }
        }
    ]
}

// const sys_002: Patch = {
//     "_id": "~sys-0.0.2",
//     "~class": "patch",
//     "version": "0.0.2",
//     "target": "system",
//     "changelog": "### Initial patch with system classes and domains",
//     "docs": [
//         {
//             "_id": "log",
//             "active": true,
//             "name": "log",
//             "description": "Contains the system logs",
//             "~class": "class",
//             "schema": {
//                 "log": {
//                     "name": "log",
//                     "type": "object",
//                     "config": {
//                         "isArray": false
//                     }
//                 }
//             }
//         }
//     ]
// }

const sys_003: Patch = {
    "_id": "~sys-0.0.3",
    "~class": "patch",
    "version": "0.0.3",
    "target": "system",
    "changelog": "### Schema Patch: v0.0.3\\\n#### New Classes: ~User, ~UserSession",
    "docs": [
        {
            "_id": "~User",
            "active": true,
            "name": "User",
            "description": "A user class for secure login",
            "~class": "class",
            "schema": {
                "username": {
                    "name": "username",
                    "type": "string",
                    "config": {
                        "primaryKey": true,
                        "maxLength": 50,
                        "mandatory": true,
                        "isArray": false
                    }
                },
                "password": {
                    "name": "password",
                    "type": "string",
                    "config": {
                        "maxLength": 50,
                        "mandatory": true,
                        "isArray": false
                    }
                },
                "email": {
                    "name": "email",
                    "type": "string",
                    "config": {
                        "maxLength": 50,
                        "isArray": false
                    }
                },
                "firstName": {
                    "name": "firstName",
                    "type": "string",
                    "config": {
                        "maxLength": 50,
                        "isArray": false
                    }
                },
                "lastName": {
                    "name": "lastName",
                    "type": "string",
                    "config": {
                        "maxLength": 50,
                        "isArray": false
                    }
                }
            }
        },
        {
            "_id": "~UserSession",
            "name": "UserSession",
            "active": true,
            "description": "Tracks user sessions",
            "~class": "class",
            "schema": {
                "username": {
                    "name": "username",
                    "type": "string",
                    "config": {
                        "maxLength": 50,
                        "isArray": false,
                        "primaryKey": true,
                        "mandatory": true
                    }
                },
                "sessionId": {
                    "name": "sessionId",
                    "type": "string",
                    "config": {
                        "maxLength": 200,
                        "primaryKey": true,
                        "isArray": false,
                        "mandatory": true
                    }
                },
                "sessionStart": {
                    "name": "sessionStart",
                    "type": "string",
                    "config": {
                        "maxLength": 100,
                        "isArray": false,
                        "mandatory": true
                    }
                },
                "sessionStatus": {
                    "name": "sessionStatus",
                    "type": "string",
                    "config": {
                        "maxLength": 100,
                        "isArray": false,
                        "mandatory": true
                    }
                },
                "sessionEnd": {
                    "name": "sessionEnd",
                    "type": "string",
                    "config": {
                        "maxLength": 100,
                        "isArray": false,
                        "mandatory": false
                    }
                }
            }
        }
    ]
};

const sys_004: Patch = {
    "_id": "~sys-0.0.4",
    "~class": "patch",
    "version": "0.0.4",
    "target": "system",
    "changelog": "### Schema Patch: v0.0.4\\n#### New Classes: ~Job, ~JobRun, ~Policy, ~AuthModule\\n#### Updates: ~User authentication fields",
    "docs": [
        {
            "_id": "~User",
            "_rev": "auto",
            "active": true,
            "name": "User",
            "description": "A user class for secure login",
            "~class": "class",
            "schema": {
                "username": {
                    "name": "username",
                    "type": "string",
                    "config": {
                        "primaryKey": true,
                        "maxLength": 50,
                        "mandatory": true,
                        "isArray": false
                    }
                },
                "password": {
                    "name": "password",
                    "type": "string",
                    "config": {
                        "maxLength": 50,
                        "mandatory": true,
                        "isArray": false
                    }
                },
                "email": {
                    "name": "email",
                    "type": "string",
                    "config": {
                        "maxLength": 50,
                        "isArray": false
                    }
                },
                "firstName": {
                    "name": "firstName",
                    "type": "string",
                    "config": {
                        "maxLength": 50,
                        "isArray": false
                    }
                },
                "lastName": {
                    "name": "lastName",
                    "type": "string",
                    "config": {
                        "maxLength": 50,
                        "isArray": false
                    }
                },
                "authMethod": {
                    "name": "authMethod",
                    "type": "string",
                    "config": {
                        "mandatory": true,
                        "maxLength": 100,
                        "isArray": false
                    }
                },
                "externalId": {
                    "name": "externalId",
                    "type": "string",
                    "config": {
                        "maxLength": 200,
                        "isArray": false
                    }
                },
                "keyDerivationSalt": {
                    "name": "keyDerivationSalt",
                    "type": "string",
                    "config": {
                        "mandatory": true,
                        "maxLength": 200,
                        "isArray": false
                    }
                }
            }
        },
        {
            "_id": "~Job",
            "active": true,
            "name": "Job",
            "description": "A long running or scheduled job",
            "~class": "class",
            "schema": {
                "_id": { "name": "_id", "type": "string", "config": { "primaryKey": true, "mandatory": true } },
                "name": { "name": "name", "type": "string", "config": { "mandatory": true } },
                "description": { "name": "description", "type": "string", "config": { "isArray": false } },
                "type": { "name": "type", "type": "string", "config": { "mandatory": true } },
                "workerPlatform": { "name": "workerPlatform", "type": "string", "config": { "mandatory": true } },
                // `content` and `hash` are optional because a job may name a compiled
                // handler instead of carrying a body (`proposal.md` §13). "Exactly one of
                // `content` and `handler`" is a rule the engine enforces (`Job.create`),
                // not something a schema can state. Relaxed at the origin as well as in
                // `~sys-0.0.20`, because 0.0.4's own `Job-Auth-Classic` seed names a
                // handler and would otherwise fail validation on a fresh stack.
                "content": { "name": "content", "type": "string", "config": { "mandatory": false } },
                "hash": { "name": "hash", "type": "string", "config": { "mandatory": false } },
                "handler": { "name": "handler", "type": "string", "config": { "mandatory": false } },
                "schedule": { "name": "schedule", "type": "string", "config": { "mandatory": false } },
                "isSingleton": { "name": "isSingleton", "type": "boolean", "config": { "defaultValue": false } },
                "isEnabled": { "name": "isEnabled", "type": "boolean", "config": { "mandatory": true, "defaultValue": true } },
                "nextRunTimestamp": { "name": "nextRunTimestamp", "type": "integer", "config": { "mandatory": false } },
                "defaultParams": { "name": "defaultParams", "type": "object", "config": { "mandatory": false } },
                "metadata": { "name": "metadata", "type": "object", "config": { "mandatory": false } }
            }
        },
        {
            "_id": "~JobRun",
            "active": true,
            "name": "JobRun",
            "description": "Execution history for jobs",
            "~class": "class",
            "schema": {
                "_id": { "name": "_id", "type": "string", "config": { "primaryKey": true, "mandatory": true } },
                "~class": { "name": "~class", "type": "string", "config": { "mandatory": true, "defaultValue": "~JobRun" } },
                "jobId": { "name": "jobId", "type": "string", "config": { "mandatory": true } },
                "status": { "name": "status", "type": "string", "config": { "mandatory": true } },
                "triggerType": { "name": "triggerType", "type": "string", "config": { "mandatory": true } },
                "startTime": { "name": "startTime", "type": "integer", "config": { "mandatory": true } },
                "endTime": { "name": "endTime", "type": "integer", "config": { "mandatory": false } },
                "durationMs": { "name": "durationMs", "type": "integer", "config": { "mandatory": false } },
                "runtimeArgs": { "name": "runtimeArgs", "type": "object", "config": { "mandatory": false } },
                "initialMetadata": { "name": "initialMetadata", "type": "object", "config": { "mandatory": false } },
                "finalMetadata": { "name": "finalMetadata", "type": "object", "config": { "mandatory": false } },
                "errorMessage": { "name": "errorMessage", "type": "string", "config": { "mandatory": false } },
                "errorStack": { "name": "errorStack", "type": "string", "config": { "mandatory": false } },
                "logs": { "name": "logs", "type": "object", "config": { "mandatory": false } },
                "workerId": { "name": "workerId", "type": "string", "config": { "mandatory": false } }
            }
        },
        {
            "_id": "~Policy",
            "active": true,
            "name": "Policy",
            "description": "Access policies for classes and documents",
            "~class": "class",
            "schema": {
                "userId": { "name": "userId", "type": "string", "config": { "mandatory": true } },
                "rule": { "name": "rule", "type": "string", "config": { "mandatory": true, "maxLength": 2000 } },
                "description": { "name": "description", "type": "string", "config": { "mandatory": false } },
                "targetClass": { "name": "targetClass", "type": "foreign_key", "config": { "mandatory": true, "isArray": true, "targetClass": "class" } }
            }
        },
        {
            "_id": "~AuthModule",
            "active": true,
            "name": "AuthModule",
            "description": "Authentication module descriptor",
            "~class": "class",
            "schema": {
                "name": { "name": "name", "type": "string", "config": { "mandatory": true } },
                "config": { "name": "config", "type": "object", "config": { "mandatory": false } },
                "jobId": { "name": "jobId", "type": "foreign_key", "config": { "mandatory": true, "targetClass": "~Job" } }
            }
        },
    ]
};

const sys_005: Patch = {
    "_id": "~sys-0.0.5",
    "~class": "patch",
    "version": "0.0.5",
    "target": "system",
    "changelog": "### Schema Patch: v0.0.5\\n#### New Documents: Job-Auth-Classic, AuthMod-Classic, Policy-System-Classes",
    "docs": [
        {
            "_id": "Job-Auth-Classic",
            "~class": "~Job",
            "active": true,
            "name": "Classic authentication",
            "description": "Derive key material from password and salt",
            "type": "user",
            "workerPlatform": "client",
            // A handler reference rather than a body, converted at the seed for the same
            // reason as `~User`'s triggers above: `0.0.14`'s system user fires the trigger
            // that runs this job. The derivation itself is `docstack.classicAuth` in
            // `./handlers.ts`; `~AuthModule.jobId` still points here, so an application
            // that supplied its own job is unaffected.
            "handler": "docstack.classicAuth",
            "isEnabled": true,
            "isSingleton": true,
            "defaultParams": {},
            "metadata": {}
        },
    ]
};

const sys_006: Patch = {
    "_id": "~sys-00.6",
    "~class": "patch",
    "version": "0.0.6",
    "target": "system",
    "changelog": "### Schema Patch: v0.0.6\\n#### New Documents: AuthMod-Classic, Policy-System-Classes",
    "docs": [
        {
            "_id": "AuthMod-Classic",
            "~class": "~AuthModule",
            "active": true,
            "name": "Classic Email/Password",
            "config": { "mode": "password" },
            "jobId": "Job-Auth-Classic"
        },
        {
            "_id": "Policy-System-Classes",
            "~class": "~Policy",
            "active": true,
            "userId": "system",
            "rule": "return true;",
            "description": "Default system policy",
            "targetClass": ["class", "~User", "~UserSession", "~Policy", "~Job", "~JobRun", "~AuthModule"]
        }
    ]
};

const sys_007: Patch = {
    "_id": "~sys-0.0.7",
    "~class": "patch",
    "version": "0.0.7",
    "target": "system",
    "changelog": "### Schema Patch: v0.0.7\\n#### Updates: enforce enum/foreign key definitions for job, policy, and user auth fields",
    "docs": [
        {
            "_id": "~User",
            "_rev": "auto",
            "active": true,
            "name": "User",
            "description": "A user class for secure login",
            "~class": "class",
            "schema": {
                "username": {
                    "name": "username",
                    "type": "string",
                    "config": {
                        "primaryKey": true,
                        "maxLength": 50,
                        "mandatory": true,
                        "isArray": false
                    }
                },
                "password": {
                    "name": "password",
                    "type": "string",
                    "config": {
                        "maxLength": 50,
                        "mandatory": true,
                        "isArray": false
                    }
                },
                "email": {
                    "name": "email",
                    "type": "string",
                    "config": {
                        "maxLength": 50,
                        "isArray": false
                    }
                },
                "firstName": {
                    "name": "firstName",
                    "type": "string",
                    "config": {
                        "maxLength": 50,
                        "isArray": false
                    }
                },
                "lastName": {
                    "name": "lastName",
                    "type": "string",
                    "config": {
                        "maxLength": 50,
                        "isArray": false
                    }
                },
                "authMethod": {
                    "name": "authMethod",
                    "type": "foreign_key",
                    "config": { "mandatory": true, "targetClass": "~AuthModule" }
                },
                "externalId": {
                    "name": "externalId",
                    "type": "string",
                    "config": {
                        "maxLength": 200,
                        "isArray": false
                    }
                },
                "keyDerivationSalt": {
                    "name": "keyDerivationSalt",
                    "type": "string",
                    "config": {
                        "mandatory": true,
                        "maxLength": 200,
                        "isArray": false
                    }
                }
            }
        },
        {
            "_id": "~Job",
            "_rev": "auto",
            "active": true,
            "name": "Job",
            "description": "A long running or scheduled job",
            "~class": "class",
            "schema": {
                "_id": { "name": "_id", "type": "string", "config": { "primaryKey": true, "mandatory": true } },
                "name": { "name": "name", "type": "string", "config": { "mandatory": true } },
                "description": { "name": "description", "type": "string", "config": { "isArray": false } },
                "type": {
                    "name": "type",
                    "type": "enum",
                    "config": { "mandatory": true, "values": [{ value: "system" }, { value: "user" }] }
                },
                "workerPlatform": {
                    "name": "workerPlatform",
                    "type": "enum",
                    "config": { "mandatory": true, "values": [{ value: "client" }, { value: "server" }, { value: "hybrid" }] }
                },
                // `content` and `hash` are optional because a job may name a compiled
                // handler instead of carrying a body (`proposal.md` §13). "Exactly one of
                // `content` and `handler`" is a rule the engine enforces (`Job.create`),
                // not something a schema can state. Relaxed at the origin as well as in
                // `~sys-0.0.20`, because 0.0.4's own `Job-Auth-Classic` seed names a
                // handler and would otherwise fail validation on a fresh stack.
                "content": { "name": "content", "type": "string", "config": { "mandatory": false } },
                "hash": { "name": "hash", "type": "string", "config": { "mandatory": false } },
                "handler": { "name": "handler", "type": "string", "config": { "mandatory": false } },
                "schedule": { "name": "schedule", "type": "string", "config": { "mandatory": false } },
                "isSingleton": { "name": "isSingleton", "type": "boolean", "config": { "defaultValue": false } },
                "isEnabled": { "name": "isEnabled", "type": "boolean", "config": { "mandatory": true, "defaultValue": true } },
                "nextRunTimestamp": { "name": "nextRunTimestamp", "type": "integer", "config": { "mandatory": false } },
                "defaultParams": { "name": "defaultParams", "type": "object", "config": { "mandatory": false } },
                "metadata": { "name": "metadata", "type": "object", "config": { "mandatory": false } }
            }
        },
        {
            "_id": "~JobRun",
            "_rev": "auto",
            "active": true,
            "name": "JobRun",
            "description": "Execution history for jobs",
            "~class": "class",
            "schema": {
                "_id": { "name": "_id", "type": "string", "config": { "primaryKey": true, "mandatory": true } },
                "~class": { "name": "~class", "type": "string", "config": { "mandatory": true, "defaultValue": "~JobRun" } },
                "jobId": { "name": "jobId", "type": "foreign_key", "config": { "mandatory": true, "targetClass": "~Job" } },
                "status": {
                    "name": "status",
                    "type": "enum",
                    "config": {
                        "mandatory": true,
                        "values": [
                            { value: "PENDING" },
                            { value: "RUNNING" },
                            { value: "SUCCESS" },
                            { value: "FAILURE" },
                            { value: "CANCELED" },
                            { value: "SKIPPED" }
                        ]
                    }
                },
                "triggerType": {
                    "name": "triggerType",
                    "type": "enum",
                    "config": { "mandatory": true, "values": [{ value: "manual" }, { value: "scheduled" }, { value: "event" }] }
                },
                "startTime": { "name": "startTime", "type": "integer", "config": { "mandatory": true } },
                "endTime": { "name": "endTime", "type": "integer", "config": { "mandatory": false } },
                "durationMs": { "name": "durationMs", "type": "integer", "config": { "mandatory": false } },
                "runtimeArgs": { "name": "runtimeArgs", "type": "object", "config": { "mandatory": false } },
                "initialMetadata": { "name": "initialMetadata", "type": "object", "config": { "mandatory": false } },
                "finalMetadata": { "name": "finalMetadata", "type": "object", "config": { "mandatory": false } },
                "errorMessage": { "name": "errorMessage", "type": "string", "config": { "mandatory": false } },
                "errorStack": { "name": "errorStack", "type": "string", "config": { "mandatory": false } },
                "logs": { "name": "logs", "type": "object", "config": { "mandatory": false } },
                "workerId": { "name": "workerId", "type": "string", "config": { "mandatory": false } }
            }
        },
        {
            "_id": "~Policy",
            "_rev": "auto",
            "active": true,
            "name": "Policy",
            "description": "Access policies for classes and documents",
            "~class": "class",
            "schema": {
                "userId": { "name": "userId", "type": "foreign_key", "config": { "mandatory": false, "targetClass": "~User" } },
                "rule": { "name": "rule", "type": "string", "config": { "mandatory": true, "maxLength": 2000 } },
                "description": { "name": "description", "type": "string", "config": { "mandatory": false } },
                "targetClass": { "name": "targetClass", "type": "foreign_key", "config": { "mandatory": true, "isArray": true, "targetClass": "class" } }
            }
        },
        {
            "_id": "system",
            "~class": "~User",
            "active": true,
            "username": "system",
            "password": "system",
            "email": "",
            "firstName": "System",
            "lastName": "User",
            "authMethod": "AuthMod-Classic",
            "externalId": "",
            "keyDerivationSalt": "system-key-derivation-salt",
        }
    ]
};

const sys_008: Patch = {
    "_id": "~sys-0.0.8",
    "~class": "patch",
    "version": "0.0.8",
    "target": "system",
    "changelog": "### Schema Patch: v0.0.8\\n#### Updates: support wrapped document keys and encrypted user secrets",
    "docs": [
        {
            "_id": "~User",
            "_rev": "auto",
            "active": true,
            "name": "User",
            "description": "A user class for secure login",
            "~class": "class",
            "schema": {
                "username": {
                    "name": "username",
                    "type": "string",
                    "config": {
                        "primaryKey": true,
                        "maxLength": 50,
                        "mandatory": true,
                        "isArray": false
                    }
                },
                "password": {
                    "name": "password",
                    "type": "string",
                    "config": {
                        "maxLength": 50,
                        "mandatory": true,
                        "isArray": false,
                        "encrypted": true
                    }
                },
                "email": {
                    "name": "email",
                    "type": "string",
                    "config": {
                        "maxLength": 50,
                        "isArray": false
                    }
                },
                "firstName": {
                    "name": "firstName",
                    "type": "string",
                    "config": {
                        "maxLength": 50,
                        "isArray": false
                    }
                },
                "lastName": {
                    "name": "lastName",
                    "type": "string",
                    "config": {
                        "maxLength": 50,
                        "isArray": false
                    }
                },
                "authMethod": {
                    "name": "authMethod",
                    "type": "foreign_key",
                    "config": { "mandatory": true, "targetClass": "~AuthModule" }
                },
                "externalId": {
                    "name": "externalId",
                    "type": "string",
                    "config": {
                        "maxLength": 200,
                        "isArray": false
                    }
                },
                "keyDerivationSalt": {
                    "name": "keyDerivationSalt",
                    "type": "string",
                    "config": {
                        "mandatory": true,
                        "maxLength": 200,
                        "isArray": false
                    }
                },
                "wrappedDocumentKey": {
                    "name": "wrappedDocumentKey",
                    "type": "string",
                    "config": {
                        "mandatory": false,
                        "maxLength": 4096,
                        "isArray": false,
                        "encrypted": false
                    }
                }
            }
        },
        {
            "_id": "system",
            "_rev": "auto",
            "~class": "~User",
            "active": true,
            "username": "system",
            "password": "system",
            "email": "",
            "firstName": "System",
            "lastName": "User",
            "authMethod": "AuthMod-Classic",
            "externalId": "",
            "keyDerivationSalt": "system-key-derivation-salt",
            "wrappedDocumentKey": ""
        }
    ]
};

const sys_009: Patch = {
    "_id": "~sys-0.0.9",
    "~class": "patch",

    "version": "0.0.9",
    "target": "system",
    "changelog": "### Schema Patch: v0.0.9\\n#### Updates: restrict ~User access to the owner and system user",
    "docs": [
        {
            "_id": "Policy-System-Classes",
            "_rev": "auto",
            "~class": "~Policy",
            "active": true,
            "userId": "system",
            "rule": "return true;",
            "description": "Default system policy",
            "targetClass": ["class", "~UserSession", "~Policy", "~Job", "~JobRun", "~AuthModule"]
        },
        {
            "_id": "Policy-User-SelfAccess",
            "~class": "~Policy",
            "active": true,
            "rule": "if (!session || session.sessionStatus !== 'active') return false; if (session.username === 'system') return true; const targetUsername = document?.username || document?._id; return targetUsername === session.username;",
            "description": "Allow users to access only their own user document or the system user",
            "targetClass": ["~User"]
        }
    ]
};

const sys_010: Patch = {
    "_id": "~sys-0.0.10",
    "~class": "patch",
    "version": "0.0.10",
    "target": "system",
    "changelog": "### Schema Patch: v0.0.10\\n#### Updates: enforce ~UserSession references an existing ~User via userId",
    "docs": [
        {
            "_id": "~UserSession",
            "_rev": "auto",
            "name": "UserSession",
            "active": true,
            "description": "Tracks user sessions",
            "~class": "class",
            "schema": {
                "userId": {
                    "name": "userId",
                    "type": "foreign_key",
                    "config": {
                        "mandatory": true,
                        "targetClass": "~User",
                        "isArray": false
                    }
                },
                "username": {
                    "name": "username",
                    "type": "string",
                    "config": {
                        "maxLength": 50,
                        "isArray": false,
                        "primaryKey": true,
                        "mandatory": true
                    }
                },
                "sessionId": {
                    "name": "sessionId",
                    "type": "string",
                    "config": {
                        "maxLength": 200,
                        "primaryKey": true,
                        "isArray": false,
                        "mandatory": true
                    }
                },
                "sessionStart": {
                    "name": "sessionStart",
                    "type": "string",
                    "config": {
                        "maxLength": 100,
                        "isArray": false,
                        "mandatory": true
                    }
                },
                "sessionStatus": {
                    "name": "sessionStatus",
                    "type": "string",
                    "config": {
                        "maxLength": 100,
                        "isArray": false,
                        "mandatory": true
                    }
                },
                "sessionEnd": {
                    "name": "sessionEnd",
                    "type": "string",
                    "config": {
                        "maxLength": 100,
                        "isArray": false,
                        "mandatory": false
                    }
                }
            }
        }
    ]
};

syspatches.push(sys_001, /* sys_002 ,*/ sys_003, sys_004, sys_005, sys_006, sys_007, sys_008, sys_009, sys_010);

const sys_011: Patch = {
    "_id": "~sys-0.0.11",
    "~class": "patch",
    "version": "0.0.11",
    "target": "system",
    "changelog": "### Schema Patch: v0.0.11\\n#### New Class: ~Group",
    "docs": [
        {
            "_id": "~Group",
            "active": true,
            "name": "Group",
            "description": "Represents a user group",
            "~class": "class",
            "schema": {
                "name": { "name": "name", "type": "string", "config": { "primaryKey": true, "mandatory": true, "maxLength": 100, "isArray": false } }
            }
        }
    ]
};

const sys_012: Patch = {
    "_id": "~sys-0.0.12",
    "~class": "patch",
    "version": "0.0.12",
    "target": "system",
    "changelog": "### Schema Patch: v0.0.12\\n#### Updates: introduce groups, optional policy principals, and group-aware sessions",
    "docs": [
        {
            "_id": "~User",
            "_rev": "auto",
            "active": true,
            "name": "User",
            "description": "A user class for secure login",
            "~class": "class",
            "schema": {
                "username": {
                    "name": "username",
                    "type": "string",
                    "config": {
                        "primaryKey": true,
                        "maxLength": 50,
                        "mandatory": true,
                        "isArray": false
                    }
                },
                "password": {
                    "name": "password",
                    "type": "string",
                    "config": {
                        "maxLength": 50,
                        "mandatory": true,
                        "isArray": false,
                        "encrypted": true
                    }
                },
                "groupId": {
                    "name": "groupId",
                    "type": "foreign_key",
                    "config": {
                        "mandatory": true,
                        "isArray": true,
                        "targetClass": "~Group"
                    }
                },
                "email": {
                    "name": "email",
                    "type": "string",
                    "config": {
                        "maxLength": 50,
                        "isArray": false
                    }
                },
                "firstName": {
                    "name": "firstName",
                    "type": "string",
                    "config": {
                        "maxLength": 50,
                        "isArray": false
                    }
                },
                "lastName": {
                    "name": "lastName",
                    "type": "string",
                    "config": {
                        "maxLength": 50,
                        "isArray": false
                    }
                },
                "authMethod": {
                    "name": "authMethod",
                    "type": "foreign_key",
                    "config": { "mandatory": true, "targetClass": "~AuthModule" }
                },
                "externalId": {
                    "name": "externalId",
                    "type": "string",
                    "config": {
                        "maxLength": 200,
                        "isArray": false
                    }
                },
                "keyDerivationSalt": {
                    "name": "keyDerivationSalt",
                    "type": "string",
                    "config": {
                        "mandatory": true,
                        "maxLength": 200,
                        "isArray": false
                    }
                },
                "wrappedDocumentKey": {
                    "name": "wrappedDocumentKey",
                    "type": "string",
                    "config": {
                        "mandatory": false,
                        "maxLength": 4096,
                        "isArray": false,
                        "encrypted": false
                    }
                }
            }
        },
        {
            "_id": "~UserSession",
            "_rev": "auto",
            "name": "UserSession",
            "active": true,
            "description": "Tracks user sessions",
            "~class": "class",
            "schema": {
                "userId": {
                    "name": "userId",
                    "type": "foreign_key",
                    "config": {
                        "mandatory": true,
                        "targetClass": "~User",
                        "isArray": false
                    }
                },
                "groupId": {
                    "name": "groupId",
                    "type": "foreign_key",
                    "config": {
                        "mandatory": true,
                        "targetClass": "~Group",
                        "isArray": true
                    }
                },
                "username": {
                    "name": "username",
                    "type": "string",
                    "config": {
                        "maxLength": 50,
                        "isArray": false,
                        "primaryKey": true,
                        "mandatory": true
                    }
                },
                "sessionId": {
                    "name": "sessionId",
                    "type": "string",
                    "config": {
                        "maxLength": 200,
                        "primaryKey": true,
                        "isArray": false,
                        "mandatory": true
                    }
                },
                "sessionStart": {
                    "name": "sessionStart",
                    "type": "string",
                    "config": {
                        "maxLength": 100,
                        "isArray": false,
                        "mandatory": true
                    }
                },
                "sessionStatus": {
                    "name": "sessionStatus",
                    "type": "string",
                    "config": {
                        "maxLength": 100,
                        "isArray": false,
                        "mandatory": true
                    }
                },
                "sessionEnd": {
                    "name": "sessionEnd",
                    "type": "string",
                    "config": {
                        "maxLength": 100,
                        "isArray": false,
                        "mandatory": false
                    }
                }
            }
        },
        {
            "_id": "~Policy",
            "_rev": "auto",
            "active": true,
            "name": "Policy",
            "description": "Access policies for classes and documents",
            "~class": "class",
            "schema": {
                "userId": { "name": "userId", "type": "foreign_key", "config": { "mandatory": false, "targetClass": "~User" } },
                "groupId": { "name": "groupId", "type": "foreign_key", "config": { "mandatory": false, "targetClass": "~Group" } },
                "rule": { "name": "rule", "type": "string", "config": { "mandatory": true, "maxLength": 2000 } },
                "description": { "name": "description", "type": "string", "config": { "mandatory": false } },
                "targetClass": { "name": "targetClass", "type": "foreign_key", "config": { "mandatory": true, "isArray": true, "targetClass": "class" } }
            }
        }
    ]
};

const sys_013: Patch = {
    "_id": "~sys-0.0.13",
    "~class": "patch",
    "version": "0.0.13",
    "target": "system",
    "changelog": "### Schema Patch: v0.0.13\\n#### New Documents: Group-Admin, Group-Default\\n#### Updates: ~User with after trigger for wrappedDocumentKey",
    "docs": [
        {
            "_id": "Group-Admin",
            "~class": "~Group",
            "active": true,
            "name": "Admin"
        },
        {
            "_id": "Group-Default",
            "~class": "~Group",
            "active": true,
            "name": "Default"
        }
        ,
        {
            "_id": "~User",
            "_rev": "auto",
            "active": true,
            "name": "User",
            "description": "A user class for secure login",
            "~class": "class",
            // Handler references, not bodies - and converted *here*, at the patch that
            // first installed them, as well as in `~sys-0.0.20`. A fresh stack applies
            // this patch and then `0.0.14`, which seeds the `system` user and so fires
            // both triggers: with bodies here, that write needs an evaluator and an
            // application could never open with none (`ports.md` §5.2). Rewriting a
            // historical patch is safe because the ledger records versions rather than
            // content: a fresh stack gets references from the start, and a stack already
            // past this version is corrected by `0.0.20`.
            "triggers": [
                { "name": "ensure-salt", "order": "before", "handler": "docstack.ensureSalt" },
                {
                    "name": "auto-wrap-document-key", "order": "before",
                    "handler": "docstack.autoWrapDocumentKey"
                }
            ],
            "schema": {
                "username": {
                    "name": "username",
                    "type": "string",
                    "config": {
                        "primaryKey": true,
                        "maxLength": 50,
                        "mandatory": true,
                        "isArray": false
                    }
                },
                "password": {
                    "name": "password",
                    "type": "string",
                    "config": {
                        "maxLength": 50,
                        "mandatory": true,
                        "isArray": false,
                        "encrypted": true
                    }
                },
                "groupId": {
                    "name": "groupId",
                    "type": "foreign_key",
                    "config": {
                        "mandatory": true,
                        "isArray": true,
                        "targetClass": "~Group"
                    }
                },
                "email": {
                    "name": "email",
                    "type": "string",
                    "config": {
                        "maxLength": 50,
                        "isArray": false
                    }
                },
                "firstName": {
                    "name": "firstName",
                    "type": "string",
                    "config": {
                        "maxLength": 50,
                        "isArray": false
                    }
                },
                "lastName": {
                    "name": "lastName",
                    "type": "string",
                    "config": {
                        "maxLength": 50,
                        "isArray": false
                    }
                },
                "authMethod": {
                    "name": "authMethod",
                    "type": "foreign_key",
                    "config": { "mandatory": true, "targetClass": "~AuthModule" }
                },
                "externalId": {
                    "name": "externalId",
                    "type": "string",
                    "config": { "maxLength": 200, "isArray": false }
                },
                "keyDerivationSalt": {
                    "name": "keyDerivationSalt",
                    "type": "string",
                    "config": { "mandatory": true, "maxLength": 200, "isArray": false }
                },
                "wrappedDocumentKey": {
                    "name": "wrappedDocumentKey",
                    "type": "string",
                    "config": { "mandatory": false, "maxLength": 4096, "isArray": false, "encrypted": false }
                }
            }
        }
    ]
};

const sys_014: Patch = {
    "_id": "~sys-0.0.14",
    "~class": "patch",
    "version": "0.0.14",
    "target": "system",
    "changelog": "### Schema Patch: v0.0.14\\n#### New Documents: Policy-Admin, Policy-User-SelfAccess\\n#### Updates: system user with groupId",
    "docs": [
        {
            "_id": "system",
            "_rev": "auto",
            "~class": "~User",
            "active": true,
            "username": "system",
            "password": "system",
            "groupId": ["Group-Admin"],
            "email": "",
            "firstName": "System",
            "lastName": "User",
            "authMethod": "AuthMod-Classic",
            "externalId": "",
        },
        {
            "_id": "Policy-Admin",
            "~class": "~Policy",
            "active": true,
            "groupId": "Group-Admin",
            "rule": "return true;",
            "description": "Default admin policy",
            "targetClass": ["class", "~UserSession", "~Policy", "~Job", "~JobRun", "~AuthModule", "~Group"]
        },
        {
            "_id": "Policy-User-SelfAccess",
            "_rev": "auto",
            "~class": "~Policy",
            "active": true,
            "rule": "if (!session || session.sessionStatus !== 'active') return false; if (session.username === 'system') return true; const targetUsername = document?.username || document?._id; return targetUsername === session.username;",
            "description": "Allow users to access only their own user document or the system user",
            "targetClass": ["~User"]
        }
    ]
};


/**
 * Ephemeral classes, and the first of them.
 *
 * `ephemeral` on a class model says its documents describe *this run of this client*
 * rather than the stack's data: they are emptied when the stack next opens, and they never
 * replicate. That is a property of the class, declared once, rather than a shape the sync
 * filter has to recognise document by document - which is what log records needed before,
 * and what any future kind of derived local state would have needed again. See ADR-0028.
 *
 * `~Log` is the class the client's own diagnostics move onto. They used to be written as a
 * bare `{ log }` with no `~class` at all, precisely to skip the authoring path's cost -
 * which left the sync filter nothing to key on, and put query selectors on remotes in the
 * clear (ADR-0027).
 */
const sys_015: Patch = {
    "_id": "~sys-0.0.15",
    "~class": "patch",
    "version": "0.0.15",
    "target": "system",
    "changelog": "### Schema Patch: v0.0.15\\n#### New attributes: class.ephemeral, class.simple\\n#### New Class: ~Log",
    "docs": [
        {
            "_id": "class",
            "_rev": "auto",
            "active": true,
            "name": "class",
            "description": "A class document representing a data model class",
            "~class": "~self",
            "schema": {
                "ephemeral": {
                    "name": "ephemeral",
                    "type": "boolean",
                    "description": "Contents are local to one run: emptied when the stack next opens, and never replicated.",
                    "config": {
                        "mandatory": false,
                        "isArray": false,
                        "defaultValue": false
                    }
                },
                "simple": {
                    "name": "simple",
                    "type": "boolean",
                    "description": "Documents are stored as given: no schema, no validation, no triggers, no relations.",
                    "config": {
                        "mandatory": false,
                        "isArray": false,
                        "defaultValue": false
                    }
                }
            }
        },
        {
            "_id": "~Log",
            "active": true,
            "ephemeral": true,
            "simple": true,
            "name": "~Log",
            "description": "This client's own diagnostic records. Local to one run, stored as given.",
            "~class": "class",
            "schema": {}
        }
    ]
};

/**
 * Tenancy declared at the datamodel.
 *
 * `tenants` on a class model names the tenant spaces the class belongs to. A tenant is a
 * stack (ADR-0030): the declaration is what a sync channel's entitlement is compiled
 * against - which stacks the channel is served at all, and which classes travel over a
 * stack that holds a mix of declarations. A class with no declaration is tenant-neutral
 * and follows its stack, so a datamodel that never declares one keeps today's behavior
 * exactly.
 */
const sys_016: Patch = {
    "_id": "~sys-0.0.16",
    "~class": "patch",
    "version": "0.0.16",
    "target": "system",
    "changelog": "### Schema Patch: v0.0.16\\n#### New attribute: class.tenants",
    "docs": [
        {
            "_id": "class",
            "_rev": "auto",
            "active": true,
            "name": "class",
            "description": "A class document representing a data model class",
            "~class": "~self",
            // Patch hydration merges `schema` attribute by attribute (ADR-0038): an
            // entry here overlays the stored one, an absent attribute stays as stored,
            // and an explicit `null` drops it. The restatement of `ephemeral`/`simple`
            // below predates the merge - hydration used to replace the whole schema, so
            // a patch had to carry the full set - and is kept: under merge it lands on
            // identical definitions and changes nothing.
            "schema": {
                "ephemeral": {
                    "name": "ephemeral",
                    "type": "boolean",
                    "description": "Contents are local to one run: emptied when the stack next opens, and never replicated.",
                    "config": {
                        "mandatory": false,
                        "isArray": false,
                        "defaultValue": false
                    }
                },
                "simple": {
                    "name": "simple",
                    "type": "boolean",
                    "description": "Documents are stored as given: no schema, no validation, no triggers, no relations.",
                    "config": {
                        "mandatory": false,
                        "isArray": false,
                        "defaultValue": false
                    }
                },
                "tenants": {
                    "name": "tenants",
                    "type": "string",
                    "description": "Tenant spaces this class belongs to; a tenant is a stack. Absent means tenant-neutral.",
                    "config": {
                        "mandatory": false,
                        "isArray": true
                    }
                }
            }
        }
    ]
};

/**
 * `~JobRun.jobId` becomes optional (ADR-0044): a patch's one-shot job leaves its
 * receipt as a `~JobRun`, but patch jobs are deliberately never persisted as
 * `~Job` documents, so their receipts have no row to point at - they omit
 * `jobId` and carry the patch identity in `runtimeArgs` instead. A scheduler run
 * still writes its `jobId`; the foreign key still validates whenever present.
 * An ADR-0038 merge fragment: one attribute restated, everything else untouched.
 */
const sys_017: Patch = {
    "_id": "~sys-0.0.17",
    "~class": "patch",
    "version": "0.0.17",
    "target": "system",
    "changelog": "### Schema Patch: v0.0.17\\n#### ~JobRun.jobId optional (patch job receipts, ADR-0044)",
    "docs": [
        {
            "_id": "~JobRun",
            "_rev": "auto",
            "~class": "class",
            "schema": {
                "jobId": { "name": "jobId", "type": "foreign_key", "config": { "mandatory": false, "targetClass": "~Job" } }
            }
        }
    ]
};

/**
 * Cryptographic access scopes arrive; the JS-rule policy engine retires
 * (ADR-0045, spec 02). `~AccessScope` is the carrier of the ONE access-control
 * language: a scope's CEK travels ABE-sealed under its attribute formula, and
 * denial is decryption failure - nothing evaluates rules anymore. The three
 * seeded `~Policy` documents are deactivated in place: nothing reads them, and
 * an inert-but-active policy would misstate what governs access. Their class
 * stays for legacy data.
 */
const sys_018: Patch = {
    "_id": "~sys-0.0.18",
    "~class": "patch",
    "version": "0.0.18",
    "target": "system",
    "changelog": "### Schema Patch: v0.0.18\\n#### New Class: ~AccessScope (cryptographic access, ADR-0045)\\n#### Deactivated: seeded ~Policy documents (policy engine retired)",
    "docs": [
        {
            "_id": "~AccessScope",
            "~class": "class",
            "active": true,
            "name": "AccessScope",
            "description": "A named set of content sealed under one CEK, itself ABE-encrypted under the scope's attribute policy (ADR-0045)",
            "schema": {
                "scopeId": { "name": "scopeId", "type": "string", "config": { "mandatory": true } },
                "policyString": { "name": "policyString", "type": "string", "config": { "mandatory": true } },
                "abeWrappedCek": { "name": "abeWrappedCek", "type": "string", "config": { "mandatory": true } },
                "kid": { "name": "kid", "type": "string", "config": { "mandatory": true, "maxLength": 16 } },
                "version": { "name": "version", "type": "integer", "config": { "mandatory": true } },
                "encryptedMarker": { "name": "encryptedMarker", "type": "object", "config": { "mandatory": true } }
            }
        },
        { "_id": "Policy-System-Classes", "_rev": "auto", "~class": "~Policy", "active": false },
        { "_id": "Policy-Admin", "_rev": "auto", "~class": "~Policy", "active": false },
        { "_id": "Policy-User-SelfAccess", "_rev": "auto", "~class": "~Policy", "active": false }
    ]
};

/**
 * The `~Policy` class model retires (ADR-0045, spec 02 §5 "class deprecated").
 *
 * 0.0.18 deactivated the three seeded policy documents; this deactivates the
 * class that described them, which is DocStack's own soft-delete idiom rather
 * than a tombstone: `getClassModels` (the class list a workbench renders, and
 * `useClassList`) reads through the `active` filter and stops offering it,
 * while `getClassModel` resolves by id without that filter, so a consumer's
 * own legacy `~Policy` documents stay readable and writable instead of
 * becoming documents of a class that cannot be resolved.
 *
 * The earlier patches that created the class and seeded its documents are left
 * exactly as they are: the system chain is cumulative and immutable, a fresh
 * install replays it in order, and 0.0.6/0.0.9/0.0.14 need the class 0.0.4
 * creates in order to validate what they seed. Retiring something is a patch on
 * top, never a rewrite underneath.
 */
const sys_019: Patch = {
    "_id": "~sys-0.0.19",
    "~class": "patch",
    "version": "0.0.19",
    "target": "system",
    "changelog": "### Schema Patch: v0.0.19\\n#### Deactivated: the ~Policy class model (the rule engine retired in 0.0.18)",
    "docs": [
        { "_id": "~Policy", "_rev": "auto", "~class": "class", "active": false }
    ]
};

/**
 * The engine's own handler bodies stop being source.
 *
 * `~User`'s two triggers and the job the second one calls were JavaScript strings in this
 * datamodel, which made password authentication replicated source and meant every
 * application evaluated three strings before it could log anybody in. They are compiled
 * handlers now (`./handlers.ts`, `proposal.md` §13), and this patch points the documents
 * at them by name.
 *
 * Two things this unlocks, both from `ports.md` §5. An application can now install no
 * runtime evaluator at all and still open a stack, which is §5.2's claim and was
 * unreachable while the engine needed one itself. And a sandbox becomes worth building:
 * §5.5 - one that had to keep these three working would have to expose `cryptoEngine`,
 * `db.get` and the job engine to every body.
 *
 * `triggers` is restated whole, which is how a trigger list changes - only `schema` merges
 * per key (ADR-0038). The job keeps its `~AuthModule` indirection, so an application that
 * supplied its own authentication job is unaffected; its `content` and `hash` are emptied
 * rather than deleted, because a patch document merges and cannot remove a key.
 */
const sys_020: Patch = {
    "_id": "~sys-0.0.20",
    "~class": "patch",
    "version": "0.0.20",
    "target": "system",
    "changelog": "### Schema Patch: v0.0.20\n#### ~Job gains `handler` and relaxes `content`/`hash`\\n#### The engine's own triggers and auth job become compiled handlers",
    "docs": [
        {
            "_id": "~Job",
            "_rev": "auto",
            "~class": "class",
            "schema": {
                "content": { "name": "content", "type": "string", "config": { "mandatory": false } },
                "hash": { "name": "hash", "type": "string", "config": { "mandatory": false } },
                "handler": { "name": "handler", "type": "string", "config": { "mandatory": false } }
            }
        },
        {
            "_id": "~User",
            "_rev": "auto",
            "~class": "class",
            "triggers": [
                { "name": "ensure-salt", "order": "before", "handler": "docstack.ensureSalt" },
                {
                    "name": "auto-wrap-document-key", "order": "before",
                    "handler": "docstack.autoWrapDocumentKey"
                }
            ]
        },
        {
            "_id": "Job-Auth-Classic",
            "_rev": "auto",
            "~class": "~Job",
            "handler": "docstack.classicAuth",
            "content": "",
            "hash": ""
        }
    ]
};

syspatches.push(sys_011, sys_012, sys_013, sys_014, sys_015, sys_016, sys_017, sys_018, sys_019, sys_020);

/**
 * Every document id the system patches seed.
 *
 * Derived from the patches rather than hand-listed, so it cannot drift as the datamodel
 * grows. Load-bearing for replication: each client applies these patches for itself, so
 * every one of these documents already exists on every client. Sending them costs quota
 * and invites conflicts - two devices writing `Policy-Admin` independently - while
 * telling a peer nothing it did not already know. See ADR-0023.
 *
 * @example
 * ```typescript
 * SYSTEM_SEEDED_DOC_IDS.includes("Group-Admin"); // true - patch-seeded everywhere
 * SYSTEM_SEEDED_DOC_IDS.includes("user-alice");  // false - created by an application
 * ```
 */
export const SYSTEM_SEEDED_DOC_IDS: readonly string[] = Object.freeze([
    ...new Set(
        syspatches.flatMap(patch => ((patch as any).docs ?? [])
            .map((doc: any) => doc?._id)
            .filter((id: unknown): id is string => typeof id === "string"))
    ),
]);

export async function getSystemPatches(currentVersion: string) {
    // The auth job's content hash used to be recomputed here and patched into the seed,
    // because the body lived in this module and a stale literal would have failed
    // verification. The body is a compiled handler now (`./handlers.ts`), so there is no
    // content to hash and nothing to fix up: a handler is versioned by the application
    // build.

    // Hand back copies, never the module-level definitions themselves. A consumer that
    // mutates what it is given (or a future change inside applyPatch) would otherwise
    // corrupt the system schema for every stack created later in the same process.
    return syspatches
        .slice()
        .sort((a, b) => semver.compare(a.version, b.version))
        .filter((patch) => semver.gt(patch.version, currentVersion))
        .map((patch) => JSON.parse(JSON.stringify(patch)) as typeof patch)
}

export async function getAllSystemPatches() {
    return syspatches.sort((a, b) => semver.compare(a.version, b.version));
}