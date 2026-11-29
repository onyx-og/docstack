import { Class as Class_, DesignDocument, isAttributeModel, TriggerModel } from "@docstack/shared";
import createLogger from "../utils/logger/index.js";
// import ReferenceAttribute from '../Reference';
import { Stack, ClassModel, Attribute as Attribute_, AttributeModel, Document } from "@docstack/shared";
import Attribute from "./attribute.js";
import type { Logger } from '../utils/logger/index.js';
import { Trigger } from "./trigger/index.js";
import { z } from "zod";
import clientLogger from "../utils/logger/index.js";

/**
 * How a Class instance should be built.
 *
 * @example
 * ```typescript
 * // Just the schema, for validating one write - no live subscription to release.
 * const schemaOnly = await Class.fetch(stack, 'Task', { subscribe: false });
 * ```
 */
export type ClassBuildOptions = {
    /**
     * Whether the instance watches its documents and emits `doc` events. Defaults to
     * `true`.
     *
     * Set it to `false` for an instance that is only being read for its schema.
     * Subscribing is not free - the handle lives until it is closed - so a caller that
     * builds a Class per write or per read row must not subscribe, or the database
     * accumulates live feeds and PouchDB warns about its `destroyed` listeners.
     */
    subscribe?: boolean;
};

/**
 * Writes a prospective schema for a class and reports whether it landed.
 *
 * A schema change persists **before** it is applied to the instance. A refusal - the
 * lock on a class with encrypted attributes, a write conflict, parent-class validation
 * (`plugins/pouchdb.ts`) - must not leave the object claiming a shape the database does
 * not hold, which is what mutating first did: propagation runs inside the class write,
 * and a refusal there aborts the write after the instance had already been changed.
 *
 * A detached class (no stack or no id) has nothing to persist to and nothing that can
 * diverge, so it reports success after logging, exactly as it did before.
 *
 * Module-level rather than a private method on purpose: a private member would make
 * this `Class` structurally incompatible with the abstract `Class` in
 * `@docstack/shared`, which the attribute assignments below rely on.
 *
 * @param classObj - The class whose schema is changing.
 * @param nextSchema - The schema the class should end up with.
 * @param fnLogger - The calling method's logger, so failures are attributed to it.
 * @returns `true` when the caller may apply the change, `false` when it must not.
 */
const persistSchema = async (
    classObj: Class,
    nextSchema: ClassModel["schema"],
    fnLogger: Logger
): Promise<boolean> => {
    if (!classObj.stack || !classObj.id) {
        fnLogger.error("Class not updated on db because of missing stack or id");
        return true;
    }
    try {
        await classObj.stack.updateClass(classObj, { ...classObj.getModel(), schema: nextSchema });
        return true;
    } catch (error) {
        fnLogger.error("Class not updated on db, leaving this instance unchanged", error);
        return false;
    }
};

/**
 * Represents a data class (schema definition) in the DocStack database.
 * 
 * A Class defines the structure of documents, including their attributes,
 * validation rules (via Zod), and triggers that execute during document operations.
 * 
 * Use the static factory methods ({@link Class.create}, {@link Class.fetch}) to
 * instantiate classes - the constructor is private.
 * 
 * @example
 * ```typescript
 * // Create a new class with schema
 * const taskClass = await Class.create(stack, 'Task', 'class', 'User Tasks');
 * 
 * // Add attributes to define the schema
 * await Attribute.create(taskClass, 'title', 'string', 'Task Title', { mandatory: true });
 * await Attribute.create(taskClass, 'isComplete', 'boolean', 'Done?', { defaultValue: false });
 * 
 * // Create documents (cards) of this class
 * const task = await taskClass.add({ title: 'My Task', isComplete: false });
 * ```
 * 
 * @extends Class_
 */

class Class extends Class_ {
    /** Reference to the parent stack instance. */
    stack: Stack | undefined;
    /** The name of this class (e.g., 'Task', 'User'). */
    name!: string;
    /** The class type (e.g., 'class', '~self'). */
    type!: ClassModel["~class"];
    /** Optional description of the class purpose. */
    description?: string;
    /** Map of attribute names to Attribute instances defining the schema. */
    attributes: { [name: string]: Attribute } = {};
    /** The raw schema definition from the ClassModel. */
    schema: ClassModel["schema"] = {};
    /** Zod schema for runtime validation of document data. */
    schemaZOD: z.ZodObject<any> = z.object({});
    /** The unique identifier for this class (e.g., 'Task', 'Class-123'). */
    id?: string;
    /** The underlying ClassModel document. */
    model!: ClassModel;
    /** Current state indicating if the class is processing an operation. */
    state: "busy" | "idle" = "idle";
    static logger: Logger = createLogger().child({ module: "class" });
    logger!: Logger;
    /** Array of triggers that execute before/after document operations. */
    triggers: Trigger[] = [];

    private constructor() {
        super();
        // Private constructor to prevent direct instantiation
        /* Populated on async build */
        // this.id = null; 
    }

    // TODO: Test
    /*
    inheritAttributes( parentClass: Class ) {
        let parentAttributes = parentClass.getAttributes();
        for ( let attribute of parentAttributes ) {
            this.addAttribute(attribute);
        }
    } */

    build = async (): Promise<Class> => {
        // A plain `async` body, NOT `new Promise(async (resolve, reject) => ...)`.
        //
        // That shape was here and silently swallowed every failure: a rejection from an
        // awaited call inside an async executor is not forwarded to `reject`, so the
        // promise never settled - the caller's `await` hung forever - and the error
        // escaped as an unhandled rejection. A hang is worse than a throw, because there
        // is nothing to catch and nothing in a log to read. `updateCard`,
        // `addOrUpdateCard` and `Domain.build` had the same shape; all four are plain
        // async bodies now, where a throw is simply a rejection.
        //
        // The failures themselves are unchanged, except that they reject with an `Error`
        // rather than a bare string - which is what the rest of the engine throws, and
        // the only form a caller can read a message or a stack off.
        const stack = this.getStack();
        if (!stack) throw new Error("Missing stack assignment");

        const classModel = await stack.addClass(this);
        if (!classModel) throw new Error("unable to get classModel. Check logs");

        // Hydrate model
        this.setModel(classModel);
        Class.logger.info("build - classModel", { classModel: classModel });
        this.setId(classModel._id);
        return this;
    }

    init = (
        stack: Stack | null,
        id: string,
        name: string,
        type: ClassModel["~class"],
        description?: string,
        schema: ClassModel["schema"] = {}
        // parentClass: Class | null
    ) => {
        // this.parentClass = parentClass;
        if (stack) {
            this.stack = stack;
        }
        this.name = name;
        this.id = id;
        this.description = description;
        this.type = type;
        // this.attributes = [];
        // this.stack = null;
        // this.id = null;
        // if (schema) {
        //     this.schema = schema;
        // }
        this.setModel({
            "~class": type, _id: id, active: true,
            name, description,
            schema, triggers: [],
        });

        this.logger = clientLogger(stack).child({ module: "class", className: this.name });
        // TODO: Waiting for test of method
        // if (parentClass) this.inheritAttributes(parentClass);
    }


    /**
     * Gets a Class instance without persisting it to the database.
     * Use this for working with existing class models or for testing.
     * Sets up a document change listener for real-time updates.
     * 
     * @param stack - The parent stack instance
     * @param id - The class ID
     * @param name - The class name
     * @param type - The class type
     * @param description - Optional description
     * @param schema - Initial schema definition
     * @returns A new Class instance (not persisted)
     */
    public static get = (
        stack: Stack,
        id: string,
        name: string,
        type: ClassModel["~class"],
        description?: string,
        schema: ClassModel["schema"] = {},
        options?: ClassBuildOptions,
    ) => {
        const class_ = new Class();
        Class.logger.info("Received schema", { schema })
        class_.init(stack, id, name, type, description, schema);
        if (options?.subscribe !== false) {
            // Add listener for new documents of this class type. The changes feed is not
            // on the decrypting path, so this goes through the stack rather than
            // dispatching the raw change - see ADR-0020.
            class_.docSubscription = class_.stack!.subscribeClassDocs(name, class_, class_);
        }
        return class_;
    }

    /**
     * Creates a new class and persists it to the database.
     * This is the primary factory method for creating new classes.
     * 
     * @param stack - The parent stack instance
     * @param name - The name for the new class
     * @param type - The class type (typically 'class')
     * @param description - Optional description of the class
     * @param schema - Initial schema definition
     * @returns The persisted Class instance
     * 
     * @example
     * ```typescript
     * const userClass = await Class.create(stack, 'User', 'class', 'Application users');
     * ```
     */
    public static create = async (
        stack: Stack,
        name: string,
        type: ClassModel["~class"],
        description?: string,
        schema: ClassModel["schema"] = {},
    ) => {
        const class_ = Class.get(stack, name, name, type, description, schema);
        await class_.build();
        return class_;
    }

    /**
     * Builds a Class instance from a ClassModel document.
     * Hydrates attributes and triggers from the model.
     *
     * A model carrying a `_rev` is one the database already holds, so the instance is
     * built detached. A rev-less model is one the stack has never stored, and this
     * **writes it**: a caller handing over a model the stack does not have is asking for
     * the class to exist. The engine's own internals deliberately do not come through
     * here for that - `transaction-engine/sweep.ts` and `plugins/pouchdb.ts` build
     * detached with `Class.get` + `setModel`, because a write would conflict with the
     * batch's own insert (ADR-0043) - so the callers that reach the write are the ones
     * that want it.
     *
     * @param stack - The parent stack instance
     * @param classModel - The ClassModel document, stored or not
     * @param options - See {@link ClassBuildOptions}
     * @returns The hydrated Class instance
     */
    static buildFromModel = async (stack: Stack, classModel: ClassModel, options?: ClassBuildOptions) => {
        Class.logger.info("buildFromModel - Instantiate from model", { classModel });

        let classObj: Class = Class.get(
            stack, classModel._id, classModel.name,
            classModel["~class"], classModel.description,
            classModel.schema, options
        )
        classObj.setModel(classModel);
        // The rev-less half: persist what the caller stated.
        //
        // Both halves instantiate the same way now. The write used to go through
        // `Class.create(stack, name, type, description, schema)` with
        // `classModel["~class"]` where the description belongs, so a class built from a
        // declared model was stored with the literal description "class" - and since
        // `create` takes neither the model nor the options, its `triggers` were dropped
        // too and `subscribe: false` was ignored, leaving a live feed the caller had
        // asked not to open.
        //
        // `setModel` before `build`, because `build` persists whatever `getModel()`
        // reports and then re-reads the stored result. With it after, the write carried
        // the model `init` synthesizes from the positional arguments rather than the one
        // the caller passed, which is what made the loss invisible: the instance ended up
        // correct while the document did not.
        if (!classModel._rev) await classObj.build();
        return classObj;
    }

    /**
     * Fetches a class by its document ID.
     * 
     * @param stack - The parent stack instance
     * @param classId - The class document ID
     * @returns The Class instance
     * @throws Error if the class is not found
     */
    static fetchById = async (stack: Stack, classId: string) => {
        try {
            let classModel = await stack.db.get<ClassModel>(classId);
            const classObj = await Class.buildFromModel(stack, classModel);
            return classObj;
        } catch (error) {
            throw new Error(`Class not found: ${classId}`);
        }
    }

    /**
     * Fetches a class by its name.
     * This is the most common way to retrieve an existing class.
     * 
     * @param stack - The parent stack instance
     * @param className - The class name to fetch
     * @returns The Class instance, or `null` if not found
     * 
     * @example
     * ```typescript
     * const taskClass = await Class.fetch(stack, 'Task');
     * if (taskClass) {
     *     const tasks = await taskClass.getCards();
     * }
     * ```
     */
    static fetch = async (stack: Stack, className: string, options?: ClassBuildOptions) => {
        let classModel = await stack.getClassModel(className);
        if (classModel) {
            return Class.buildFromModel(stack, classModel, options);
        } else {
            return null;
        }
    }

    uniqueCheck = async (doc: Document): Promise<boolean> => {
        const fnLogger = this.logger.child({ method: "uniqueCheck", args: { doc } });
        const duplicate = await this.getByPrimaryKeys(doc);
        if (duplicate == null || duplicate._id == doc._id) {
            fnLogger.info("No duplicate found for doc");
            return true;
        } else {
            fnLogger.info("Duplicate found for doc", { duplicate });
            return false;
        }
    };

    bulkUniqueCheck = async (pKs: string[]): Promise<boolean> => {
        const fnLogger = this.logger.child({ method: "bulkUniqueCheck", args: { pKs } });
        const ddocId = await this.stack?.addDesignDocumentPKs(this.name, pKs, true);
        fnLogger.info(`Created temporary design document '${ddocId}'`);
        if (this.stack && ddocId) {
            try {
                const result = await this.stack.db.query(`${ddocId}/by_pKeys`, {
                    group: true,
                    reduce: '_count'
                });

                const hasDuplicates = result.rows.some(row => row.value > 1);

                if (hasDuplicates) {
                    // 3a. Rollback: new schema is invalid
                    fnLogger.error('Schema change invalid: new duplicates found.');
                    const finalTempDoc = await this.stack.db.get(ddocId);
                    await this.stack.db.remove(finalTempDoc);
                    return false; // Indicate failure
                } else {
                    // 3b. Execute: new schema is valid. Replace the live document.
                    fnLogger.info('Bulk unique check completed: no new duplicates found');
                    const finalTempDoc = await this.stack.db.get(ddocId) as DesignDocument;

                    // Clean up the temporary document
                    await this.stack.db.remove(finalTempDoc);
                    return true; // Indicate success
                }
            } catch (err) {
                console.error('Error during schema validation:', err);
                // Ensure the temporary document is removed on error
                try {
                    const finalTempDoc = await this.stack.db.get(ddocId);
                    await this.stack.db.remove(finalTempDoc);
                } catch (e: any) { /* ignore */ }
                return false;
            }
        } else {
            fnLogger.error(`Was unable to create temporary design document to group by`);
            return false;
        }

    }

    /**
     * Validates document data against the class schema using Zod.
     * 
     * @param data - The document data to validate
     * @returns `true` if validation passes, `false` otherwise
     */
    validate = async (data: { [key: string]: any }): Promise<boolean> => {
        const fnLogger = this.logger.child({ method: "validate" });
        const result = await this.schemaZOD.safeParseAsync(data);
        fnLogger.debug("Got result", { result });
        if (result.success) {
            return true
        } else {
            return false;
        }
    }

    // TODO Turn into method (after factory method instantiation refactory is done)
    setId = (id: string) => {
        this.id = id;
    }

    getName = () => {
        return this.name;
    }

    getStack = (): Stack | undefined => {
        return this.stack;
    }

    getDescription = (): string | undefined => {
        return this.description;
    }

    getType = () => {
        return this.type;
    }

    getId = (): string | undefined => {
        return this.id;
    }

    /**
     * Builds the schema object from the current attributes.
     * @returns The schema definition object
     */
    buildSchema = () => {
        let schema: ClassModel["schema"] = {};
        Object.entries(this.attributes).forEach(t => {
            schema[t[0]] = t[1].model
        });
        return schema;
    }

    /**
     * Returns the current ClassModel representation of this class.
     * @returns The ClassModel document
     */
    getModel = () => {
        let triggers: ClassModel["triggers"] = [];
        for (const trigger of this.triggers) {
            triggers.push(trigger.model);
        }
        let model: ClassModel = {
            _id: this.id!,
            name: this.getName(),
            description: this.getDescription(),
            "~class": this.getType(),
            schema: this.buildSchema(),
            triggers: triggers,
            active: true,
            _rev: this.model ? this.model._rev : "",
            "~createTimestamp": this.model ? this.model["~createTimestamp"] : undefined,
        };
        return model;
    }

    // [TODO] Change into buildFromModel
    /**
     * It hydrates attributes and triggers from given model
     * @param model 
     */
    setModel = (model?: ClassModel) => {
        Class.logger.info("setModel - got incoming model", { model: model });
        // Retreive current class model
        let currentModel = this.getModel();
        // Set model arg to the overwrite of the current model with the given one 
        model = Object.assign(currentModel, model);
        if (model.schema) {
            // model.schema = {...this.model.schema, ...model.schema};
            this.attributes = {};
            // Collected into one z.object() call: chaining .extend() per attribute
            // rebuilds the object schema each time, which is quadratic in attribute
            // count and ran on every class build.
            const shape: { [name: string]: z.ZodType } = {};
            for (const [key, attrModel] of Object.entries(model.schema)) {
                let attribute = new Attribute(
                    this, attrModel.name, attrModel.type, attrModel.description, attrModel.config
                );
                this.attributes[attrModel.name] = attribute;
                shape[attrModel.name] = attribute.field;
            }
            this.schemaZOD = z.object(shape);
        }

        if (model.triggers) {
            this.triggers = [];
            for (const trigger of model.triggers) {
                let trigger_ = new Trigger(trigger, this);
                this.triggers.push(trigger_);
            }
        }

        this.name = model.name;
        this.description = model.description;
        this.type = model["~class"];
        this.model = model;
        Class.logger.info("setModel - model after processing", { model: model })
    }

    /**
     * Returns the primary key attribute names for this class.
     * @returns Array of attribute names marked as primary keys
     */
    getPrimaryKeys = () => {
        return Object.values(this.attributes).filter(attr => attr.isPrimaryKey())
            .map(attr => attr.getName());
    }

    getAttributes = (...names: string[]) => {
        let attributes: typeof this.attributes = {};
        for (const attribute of Object.values(this.attributes)) {
            if (names.length > 0) {
                // filter with given names
                for (let name of names) {
                    // match?
                    if (name != null && attribute.getName() == name) {
                        attributes[attribute.name] = attribute;
                    }
                }
            } else {
                // no filter provided add all
                attributes[attribute.name] = attribute;
            }
        }
        return attributes
    }

    hasAllAttributes = (...names: string[]) => {
        let result = false;
        let attributes = this.getAttributes(...names);
        for (let attribute of Object.values(attributes)) {
            result = names.includes(attribute.getName())
            if (!result) break;
        }
        return result;
    }

    hasAnyAttributes = (...names: string[]) => {
        let result = false;
        let attributes = this.getAttributes(...names);
        for (let attribute of Object.values(attributes)) {
            result = names.includes(attribute.getName())
            if (result) break;
        }
        return result;
    }

    getEncryptedAttributes = () => {
        return Object.values(this.attributes).filter((attribute) => {
            const config = attribute.model.config;
            return config?.encrypted === true && config?.primaryKey !== true;
        });
    }

    // interface of hasAnyAttributes
    hasAttribute = (name: string) => {
        return this.hasAnyAttributes(name)
    }


    /**
     * Adds a new attribute to the class schema.
     * Persists the change to the database.
     * 
     * @param attribute - The Attribute instance or AttributeModel to add
     * @returns This Class instance for chaining
     * 
     * @example
     * ```typescript
     * await taskClass.addAttribute(new Attribute(taskClass, 'dueDate', 'string', 'Due Date'));
     * // Or use Attribute.create() for a simpler API
     * ```
     */
    addAttribute = async (attribute: Attribute_ | AttributeModel): Promise<Class> => {
        const fnLogger = this.logger.child({ method: "addAttribute", args: { attribute: attribute.name } });
        try {
            const attribute_ = isAttributeModel(attribute)
                ? new Attribute(
                    this, attribute.name, attribute.type,
                    attribute.description, attribute.config
                ) : attribute;
            const name = attribute_.getName();
            if (this.hasAttribute(name)) {
                fnLogger.error("Attribute with name " + name + " already exists within this Class");
                return this;
            }
            const attributeModel = attribute_.getModel();
            fnLogger.info("Adding attribute", { name: name, type: attributeModel });
            // Persist before applying: see `persistSchema`. The three statements below
            // run only once the write has landed, so the attribute map, the model and
            // the Zod shape never describe an attribute the database rejected.
            const nextSchema = { ...this.buildSchema(), [name]: attributeModel };
            if (!await persistSchema(this, nextSchema, fnLogger)) {
                return this;
            }
            this.attributes[name] = attribute_;
            // The schema that landed, so the model cannot drift from the written doc.
            this.model.schema = nextSchema;
            this.schemaZOD = this.schemaZOD.extend({ [name]: attribute_.field });
            // TODO: Check if this class has subclasses
            return this;
        } catch (e) {
            fnLogger.error("Failed adding attribute because: ", e)
            return this;
        }
    }

    /**
     * Modifies an existing attribute in the class schema.
     * 
     * @param name - The name of the attribute to modify
     * @param attribute - The new Attribute or AttributeModel definition
     * @returns This Class instance for chaining
     */
    modifyAttribute = async (name: string, attribute: Attribute_ | AttributeModel): Promise<Class> => {
        const fnLogger = this.logger.child({ method: "modifyAttribute", args: { name } });
        try {
            const attribute_ = isAttributeModel(attribute)
                ? new Attribute(
                    this, attribute.name, attribute.type,
                    attribute.description, attribute.config
                ) : attribute;
            const nextName = attribute_.getName();
            const attributeModel = attribute_.getModel();
            fnLogger.info(`Attempting to change attribute definition.`);
            // One write, not a remove followed by an add: the definition changes
            // atomically, and a refusal leaves the old one in place rather than
            // dropping it. The new definition may carry a different name, so a rename
            // removes the old key and adds the new one in the same schema.
            const nextSchema = { ...this.buildSchema() };
            delete nextSchema[name];
            nextSchema[nextName] = attributeModel;
            if (!await persistSchema(this, nextSchema, fnLogger)) return this;
            // `nextSchema` is what landed, so the model takes it whole rather than
            // being edited key by key - which also covers a model carrying no schema.
            this.model.schema = nextSchema;
            delete this.attributes[name];
            this.attributes[nextName] = attribute_;
            this.schemaZOD = this.schemaZOD.omit({ [name]: true }).extend({ [nextName]: attribute_.field });
            return this;
        } catch (e: any) {
            fnLogger.error(`Failed at changing the attribute definition.`, e);
        }
        return this;
    }

    /**
     * Removes an attribute from the class schema.
     * 
     * @param name - The name of the attribute to remove
     * @returns This Class instance for chaining
     */
    removeAttribute = async (name: string): Promise<Class> => {
        const fnLogger = this.logger.child({ method: "removeAttribute", args: { name } });
        // Unchanged contract: a class with no stack has nothing to remove the attribute
        // from, so it removes it nowhere, not just here.
        if (!this.stack) {
            fnLogger.error("Missing stack, cannot perform updates.");
            return this;
        }
        try {
            fnLogger.info(`Attempting to remove attribute from class.`);
            const nextSchema = { ...this.buildSchema() };
            delete nextSchema[name];
            // Awaited, unlike before: an unawaited write can be neither caught nor
            // reverted, so a refused removal used to drop the attribute from this
            // instance and from nowhere else, and reject unhandled.
            if (!await persistSchema(this, nextSchema, fnLogger)) return this;
            this.model.schema = nextSchema;
            delete this.attributes[name];
            this.schemaZOD = this.schemaZOD.omit({ [name]: true });
        } catch (e: any) {
            fnLogger.error(`Failed at removing attribute from class.`, e);
        }
        return this;
    };

    /**
     * Creates a new document (card) of this class type.
     * 
     * @param params - The document data
     * @returns The created document, or `null` if stack is not defined
     * 
     * @example
     * ```typescript
     * const task = await taskClass.addCard({
     *     title: 'My Task',
     *     isComplete: false
     * });
     * ```
     */
    addCard = async (params: { [key: string]: any }): Promise<Document | null> => {
        const fnLogger = this.logger.child({ method: "addCard", args: { params } });
        if (!this.stack) {
            fnLogger.error("Stack is not defined");
            return null;
        }
        return await this.stack.createDoc(null, this.getName(), this, params);
    }

    /**
     * Creates multiple documents (cards) of this class type in a batch.
     * 
     * @param paramsArray - Array of document data objects
     * @returns Array of created documents
     */
    addCards = async (paramsArray: { [key: string]: any }[]) => {
        const fnLogger = this.logger.child({ method: "addCards", args: { paramsArray } });
        if (!this.stack) {
            fnLogger.error("Stack is not defined");
            return [];
        }
        let addedCards: Document[] = [];
        addedCards = await this.stack.createDocs(
            paramsArray.map(params => ({ docId: null, params })), this.getName(), this
        );
        return addedCards;
    }

    getByPrimaryKeys = async (params: { [key: string]: any }): Promise<Document | null> => {
        const fnLogger = this.logger.child({ method: "getByPrimaryKeys" });
        // attempt to retrieve card by primary key
        let filter: { [key: string]: any } = {}
        let primaryKeys = this.getPrimaryKeys();
        fnLogger.info("Got primary keys", { primaryKeys });
        if (primaryKeys.length) {
            // executes a reducer function on each element of the primaryKeys array
            // that sets each primary key prop to the corresponding param value 
            primaryKeys.reduce(
                (accumulator, currentValue) => accumulator[currentValue] = params[currentValue],
                filter,
            );
            fnLogger.info("Defined filter", { filter });
            let cards = await this.getCards(filter, undefined, 0, 1);
            if (cards.length > 0) {
                return cards[0];
            } else {
                fnLogger.info("Did not find any documents with given primary key", { filter });
                return null;
            }
        } else {
            fnLogger.info("Class has no field specified as primary key");
            return null;
        }
    }

    /**
     * Creates one or more documents of this class type.
     * Convenience method that handles both single and batch creation.
     * 
     * @param params - Document data (single object for one doc, or multiple for batch)
     * @returns Single document when one param passed, array when multiple
     * 
     * @example
     * ```typescript
     * // Single document
     * const task = await taskClass.add({ title: 'Task 1' });
     * 
     * // Multiple documents
     * const tasks = await taskClass.add(
     *     { title: 'Task 1' },
     *     { title: 'Task 2' }
     * );
     * ```
     */
    async add(params: { [key: string]: any }): Promise<Document | null>;
    async add(...paramsArray: { [key: string]: any }[]): Promise<Document[]>;
    async add(...paramsArray: { [key: string]: any }[]): Promise<Document | Document[] | null> {
        const fnLogger = this.logger.child({ method: "add", args: { paramsArray } });
        const addedCards = await this.addCards(paramsArray);
        fnLogger.info("Added cards", { addedCards });
        if (paramsArray.length === 1) return addedCards[0] || null;
        return addedCards;
    }

    addOrUpdateCard = async (params: { [key: string]: any }, cardId?: string): Promise<Document | null> => {
        const fnLogger = this.logger.child({ method: "addOrUpdateCard", args: { params, cardId } });
        // Plain awaits rather than an async `new Promise` executor; see `build` above for
        // what that shape did to a failure. A conflict from `updateCard` used to hang here.
        let document: Document | null;
        if (cardId) {
            fnLogger.info("Provided document's id, performing an update");
            document = await this.updateCard(cardId, params);
        } else {
            fnLogger.info("No document id provided, checking for PKs");
            const card = await this.getByPrimaryKeys(params);
            if (card != null) {
                fnLogger.error("Duplicate card by keys");
                throw new Error("Duplicate card by keys");
            }
            document = await this.addCard(params);
        }
        fnLogger.warn("Updated document", { document })
        return document;

    }

    /**
     * Pushes a document to the database.
     * This is an alias for {@alias addOrUpdateCard}.
     * 
     * @param params - The document data
     * @param docId - Optional document ID. If provided, performs an update.
     * @returns The created or updated document
     */
    push = async (params: { [key: string]: any }, docId?: string): Promise<Document | null> => {
        return this.addOrUpdateCard(params, docId);
    }

    /**
     * Updates an existing document (card) of this class.
     * 
     * @param cardId - The document ID to update
     * @param params - The updated document data
     * @returns The updated document, or `null` if stack is not defined
     */
    updateCard = async (cardId: string, params: { [key: string]: any }): Promise<Document | null> => {
        // Plain awaits rather than an async `new Promise` executor; see `build` above.
        // This was the worst of the four: `createDoc` rejects a write that conflicts
        // (ADR-0023), and that rejection never reached the caller - two concurrent updates
        // to one document left one of them hanging forever and crashed the page with an
        // unhandled rejection.
        if (!this.stack) {
            Class.logger.info("no stack defined");
            return null;
        }
        return await this.stack.createDoc(cardId, this.getName(), this, params);
    }

    /**
     * Soft-deletes a document by setting its `active` flag to `false`.
     * 
     * @param cardId - The document ID to delete
     * @returns `true` if successful, `false` otherwise
     */
    deleteCard = async (cardId: string) => {
        const fnLogger = this.logger.child({ method: "deleteCard", args: { cardId } });
        if (this.stack) {
            const res = await this.stack.deleteDocument(cardId);
            return res;
        } else {
            fnLogger.error("Stack is not defined");
            return false;
        }
    }

    /**
     * Retrieves documents (cards) of this class type.
     * 
     * @param selector - Optional PouchDB/Mango selector for filtering
     * @param fields - Optional list of fields to return
     * @param skip - Number of documents to skip
     * @param limit - Maximum number of documents to return
     * @returns Array of matching documents
     * 
     * @example
     * ```typescript
     * // Get all tasks
     * const allTasks = await taskClass.getCards();
     * 
     * // Get incomplete tasks
     * const incomplete = await taskClass.getCards({ isComplete: { $eq: false } });
     * ```
     */
    getCards = async (selector?: { [key: string]: any }, fields?: string[], skip?: number, limit?: number, sort?: { [field: string]: "asc" | "desc" }[]) => {
        const _selector = { ...(selector || {}), "~class": { $eq: this.name } };
        this.logger.info("getCards - selector", { selector: _selector, fields, skip, limit, sort })
        let docs = (await this.stack!.findDocuments<Document>(_selector, fields, skip, limit, sort)).docs
        return docs;
    }

    /**
     * Retrieves one or more documents by their IDs.
     * 
     * @param cardId - Single ID or multiple IDs to fetch
     * @returns Single document (or null) when one ID passed, array when multiple
     * 
     * @example
     * ```typescript
     * // Get single document
     * const task = await taskClass.get('Task-123');
     * 
     * // Get multiple documents
     * const tasks = await taskClass.get('Task-1', 'Task-2', 'Task-3');
     * ```
     */
    async get(cardId: string): Promise<Document | null>;
    async get(...cardId: string[]): Promise<Document[]>;
    async get(...cardId: string[]): Promise<Document | Document[] | null> {
        const fnLogger = this.logger.child({ method: "get", args: { cardId } });
        // Counted, not type-tested. Rest parameters make `cardId` an array even for one
        // id, so `typeof cardId === "string"` was never true: a single-id call took the
        // many-ids branch and returned a one-element ARRAY, contradicting both overloads
        // above and the examples in this doc comment. A caller doing `(await
        // cls.get(id))._id` got `undefined` and no error.
        if (cardId.length === 1) {
            let docs = await this.getCards(
                { _id: { $eq: cardId[0] } },
            );
            return docs[0] || null;
        } else {
            let docs = await this.getCards(
                { _id: { $in: cardId } },
            );
            fnLogger.info("Fetched documents", { docs });
            return docs;
        }
    }

    /**
     * Adds a trigger to this class.
     * Triggers execute before or after document operations.
     * 
     * @param name - The trigger name
     * @param model - The trigger model containing the execution logic
     * @returns This Class instance for chaining
     * 
     * @example
     * ```typescript
     * await taskClass.addTrigger('generate-slug', {
     *     name: 'generate-slug',
     *     order: 'before',
     *     run: `document.slug = document.title.toLowerCase().replace(/\\s+/g, '-'); return document;`
     * });
     * ```
     */
    addTrigger = async (name: string, model: TriggerModel) => {
        const fnLogger = this.logger.child({ method: "addTrigger" });
        try {
            const trigger = new Trigger(model, this);
            this.triggers.push(trigger);
            if (this.stack) {
                this.setModel();
                let res = await this.stack.updateClass(this);
            } else {
                throw new Error(`Stack is not defined. Can't update class`);
            }
        } catch (e) {
            fnLogger.error(e);
        }
        return this;
    }

    /**
     * Removes a trigger from this class by name.
     * 
     * @param name - The name of the trigger to remove
     * @returns This Class instance for chaining
     */
    removeTrigger = async (name: string) => {
        this.triggers = this.triggers.filter(t => t.name != name)
        return this;
    }
}

export default Class;